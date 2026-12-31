/**
 * M2 runtime: per-agent MCP mounting, lazy resolution of the owning workspace,
 * release on agent disposal (and optional idle release), config hot reload, and
 * the global-name override policy.
 */
import { watch as watchDirectory, watchFile, unwatchFile } from 'node:fs'
import { join } from 'node:path'
import { DOTENV_FILES, WORKSPACE_SOURCES, loadWorkspaceConfig } from './config.js'
import { isMountable, toMcpClientConfig } from './model.js'

/** Workspace files whose change triggers a debounced reload. */
export const WATCHED_FILES = Object.freeze([
  ...WORKSPACE_SOURCES.map((source) => source.file),
  DOTENV_FILES.dsh,
  DOTENV_FILES.project,
])

const WATCHED_SET = new Set(WATCHED_FILES)

/** Stable identity of the mount-relevant part of an entry. */
export function entryFingerprint(entry) {
  return JSON.stringify(toMcpClientConfig(entry))
}

/**
 * Split parsed entries into what should mount and why the rest is skipped.
 * @param {{ servers?: object[] }} config
 * @param {{ globalNames?: Set<string>, globalPriority?: boolean }} [options]
 */
export function desiredEntries(config, options = {}) {
  const globalNames = options.globalNames ?? new Set()
  const globalPriority = options.globalPriority !== false
  const isApproved = options.isApproved ?? (() => true)
  const isDisabled = options.isDisabled ?? (() => false)
  const mountable = []
  const overriddenGlobal = []
  const skipped = []
  const pendingApproval = []
  for (const entry of config?.servers ?? []) {
    if (!isMountable(entry)) {
      skipped.push(entry)
      continue
    }
    if (isDisabled(entry)) {
      skipped.push(entry)
      continue
    }
    if (globalPriority && globalNames.has(entry.name)) {
      overriddenGlobal.push(entry.name)
      continue
    }
    if (!isApproved(entry)) {
      pendingApproval.push(entry)
      continue
    }
    mountable.push(entry)
  }
  return { mountable, overriddenGlobal, skipped, pendingApproval }
}

function errorMessage(error) {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && typeof error.message === 'string') return error.message
  return String(error)
}

function delay(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
}

async function raceTimeout(promise, ms) {
  if (!(ms > 0)) return promise
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** Per-agent runtime for workspace MCP servers. */
export class WorkspaceMcpRuntime {
  /**
   * @param {object} ctx Cordis plugin context (with workspaceRegistry / agents / tools available).
   * @param {object} [options]
   */
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.options = {
      inputs: options.inputs ?? {},
      watch: options.watch !== false,
      globalPriority: options.globalPriority !== false,
      globalNames: options.globalNames,
      debounceMs: options.debounceMs ?? 250,
      pollIntervalMs: options.pollIntervalMs ?? 1000,
      activationWaitMs: options.activationWaitMs ?? 5000,
      // 0 disables idle release. Releasing a live agent's servers costs the first
      // tool snapshot of its next turn (capture happens before agent/pre-step),
      // so idle release stays opt-in until a pre-capture trigger is verified.
      idleTimeoutMs: options.idleTimeoutMs ?? 0,
      probeTimeoutMs: options.probeTimeoutMs ?? 15_000,
      McpClientHost: options.McpClientHost,
      isApproved: options.isApproved,
      isDisabled: options.isDisabled,
      loadConfig: options.loadConfig,
      logger: options.logger,
    }
    this.workspaces = new Map()
    this.agents = new Map()
    this.retryTimers = new Set()
    this.listeners = []
    this.idleTimer = undefined
    this.started = false
    this.disposed = false
    this.probeHost = undefined
    // One MCP server mounted inside one agent's scope. The plugin fiber owns the
    // isolated McpClientHost provision and the mcp-client instance, so disposing
    // the fiber withdraws both the tools and the process. The host class comes
    // from index.js so this module stays importable offline without host peers.
    this.serverPlugin = {
      name: 'workspace-mcp-server',
      apply: (serverCtx, pluginConfig) => {
        const { inputConfig, workspaceId, serverName, sink } = pluginConfig
        try {
          const HostClass = this.options.McpClientHost
          if (typeof HostClass !== 'function') throw new Error('McpClientHost is not available')
          const host = new HostClass(serverCtx.isolate('mcpClientHost'))
          const resolved = host.validate(inputConfig, ['workspace-mcp', workspaceId, serverName])
          sink.instance = host.mount(resolved)
        } catch (error) {
          sink.error = error
        }
      },
    }
  }

  logWarn(message, error) {
    try {
      const logger = this.options.logger ?? this.ctx.logger
      logger?.warn?.(`workspace-mcp: ${message}${error === undefined ? '' : `: ${errorMessage(error)}`}`)
    } catch { /* logging must never throw into the host */ }
  }

  logInfo(message) {
    try {
      const logger = this.options.logger ?? this.ctx.logger
      logger?.info?.(`workspace-mcp: ${message}`)
    } catch { /* ignore */ }
  }

  async loadConfig(rootDir) {
    if (this.options.loadConfig) return this.options.loadConfig(rootDir)
    return loadWorkspaceConfig(rootDir, { inputs: this.options.inputs })
  }

  globalServerNames() {
    if (typeof this.options.globalNames === 'function') {
      try { return new Set(this.options.globalNames() ?? []) } catch { return new Set() }
    }
    if (this.options.globalNames instanceof Set) return this.options.globalNames
    const manager = this.ctx.get('mcpManager')
    if (!manager || typeof manager.list !== 'function') return new Set()
    try {
      return new Set(manager.list().filter((item) => item.configured).map((item) => item.name))
    } catch {
      return new Set()
    }
  }

  /** Owning workspace: own account, else the parent-session chain (subagents). */
  resolveWorkspace(agent) {
    const registry = this.ctx.get('workspaceRegistry')
    if (!registry) return undefined
    const own = registry.resolveBySession(agent.session.id)
    if (own) return own
    let header = agent.session.header
    const seen = new Set()
    while (header?.parentSession && !seen.has(header.parentSession)) {
      seen.add(header.parentSession)
      const parentWorkspace = registry.resolveBySession(header.parentSession)
      if (parentWorkspace) return parentWorkspace
      const parent = this.ctx.get('agents')?.get(header.parentSession) ?? this.ctx.get('sessions')?.get(header.parentSession)
      header = parent ? (parent.session ? parent.session.header : parent.header) : undefined
    }
    return undefined
  }

  start() {
    if (this.started || this.disposed) return
    this.started = true
    if (typeof this.ctx.on === 'function') {
      this.listeners.push(this.ctx.on('agent/created', (payload) => this.onAgentCreated(payload.agent), { global: true }))
      this.listeners.push(this.ctx.on('agent/pre-step', (payload, next) => {
        try { this.onAgentActivity(payload.agent, 'pre-step') } catch { /* never block a step */ }
        return next()
      }, { global: true }))
      this.listeners.push(this.ctx.on('agent/inbox/inserted', (payload) => {
        try { this.onAgentActivity(payload.agent, 'inbox') } catch { /* ignore */ }
      }, { global: true }))
      this.listeners.push(this.ctx.on('agent/disposed', (payload) => {
        void this.releaseAgent(payload.agent.id)
      }, { global: true }))
    }
    if (this.options.idleTimeoutMs > 0) {
      const interval = Math.max(1000, Math.min(this.options.idleTimeoutMs, 30_000))
      this.idleTimer = setInterval(() => { void this.releaseIdle() }, interval)
      this.idleTimer.unref?.()
    }
    // Existing live agents (the plugin may be installed into a running host).
    for (const agent of this.ctx.get('agents')?.list() ?? []) {
      void this.ensureAgentMounted(agent, { trigger: 'sweep' })
    }
  }

  onAgentCreated(agent) {
    if (this.disposed) return undefined
    const workspace = this.resolveWorkspace(agent)
    if (!workspace) {
      // Brand-new top-level session: workspace attach happens after creation returns.
      this.scheduleRetry(agent)
      return undefined
    }
    // Subagent / resumed agent: the listener is awaited by creation; bound the wait.
    return this.waitForMount(agent, 'agent-created')
  }

  onAgentActivity(agent, trigger) {
    if (this.disposed) return
    const state = this.agents.get(agent.id)
    if (state) state.lastActivity = Date.now()
    if (!state) {
      // Covers a first message of a session whose workspace resolved after creation,
      // and an agent released by the optional idle timeout.
      void this.ensureAgentMounted(agent, { trigger })
    }
  }

  scheduleRetry(agent) {
    const waits = [0, 20, 60, 150, 400, 1000]
    const attempt = (index) => {
      if (this.disposed) return
      const workspace = this.resolveWorkspace(agent)
      if (workspace) {
        void this.waitForMount(agent, 'late-resolve')
        return
      }
      if (index >= waits.length) return
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer)
        attempt(index + 1)
      }, waits[index])
      timer.unref?.()
      this.retryTimers.add(timer)
    }
    attempt(0)
  }

  async waitForMount(agent, trigger) {
    try {
      const mounted = this.ensureAgentMounted(agent, { trigger })
      await raceTimeout(mounted, this.options.activationWaitMs)
    } catch (error) {
      this.logWarn(`failed to mount workspace MCP servers for agent ${agent.id}`, error)
    }
  }

  ensureWorkspaceLoaded(workspace) {
    let state = this.workspaces.get(workspace.id)
    if (state) return state
    const registry = this.ctx.get('workspaceRegistry')
    const rootDir = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
    state = {
      id: workspace.id,
      rootDir,
      config: { servers: [], diagnostics: [] },
      generation: 0,
      agents: new Set(),
      watcher: undefined,
      poller: undefined,
      reloadTimer: undefined,
      loadPromise: undefined,
    }
    this.workspaces.set(workspace.id, state)
    this.startWatcher(state)
    state.loadPromise = this.loadState(state)
    return state
  }

  async loadState(state) {
    const generation = ++state.generation
    let result
    try {
      result = await this.loadConfig(state.rootDir)
    } catch (error) {
      this.logWarn(`failed to load config from ${state.rootDir}`, error)
      return undefined
    }
    if (this.disposed || state.generation !== generation) return undefined
    state.config = result ?? { servers: [], diagnostics: [] }
    if (state.config.diagnostics?.length > 0) {
      this.logWarn(`config in ${state.rootDir} has ${state.config.diagnostics.length} diagnostic(s)`)
    }
    return state.config
  }

  startWatcher(state) {
    if (!this.options.watch || state.watcher || state.poller) return
    const schedule = () => this.scheduleReload(state)
    try {
      const watcher = watchDirectory(state.rootDir, { recursive: true }, (eventType, filename) => {
        if (filename === undefined || filename === null) { schedule(); return }
        const normalized = String(filename).replaceAll('\\', '/')
        if (WATCHED_SET.has(normalized)) schedule()
      })
      watcher.on('error', (error) => {
        this.logWarn(`directory watch failed for ${state.rootDir}; falling back to polling`, error)
        try { watcher.close() } catch { /* ignore */ }
        if (state.watcher === watcher) state.watcher = undefined
        if (!this.disposed) this.startPolling(state)
      })
      state.watcher = watcher
    } catch (error) {
      this.logWarn(`directory watch unavailable for ${state.rootDir}; falling back to polling`, error)
      this.startPolling(state)
    }
  }

  startPolling(state) {
    if (state.poller || this.disposed) return
    const poller = new Map()
    for (const name of WATCHED_FILES) {
      const filePath = join(state.rootDir, name)
      const listener = (current, previous) => {
        if (current.mtimeMs !== previous.mtimeMs || current.size !== previous.size) this.scheduleReload(state)
      }
      watchFile(filePath, { persistent: false, interval: this.options.pollIntervalMs }, listener)
      poller.set(filePath, listener)
    }
    state.poller = poller
  }

  scheduleReload(state) {
    if (this.disposed) return
    if (state.reloadTimer !== undefined) clearTimeout(state.reloadTimer)
    state.reloadTimer = setTimeout(() => {
      state.reloadTimer = undefined
      void this.reloadWorkspace(state)
    }, this.options.debounceMs)
    state.reloadTimer.unref?.()
  }

  async reloadWorkspace(state) {
    if (this.disposed) return
    await this.loadState(state)
    if (this.disposed) return
    for (const agentId of [...state.agents]) {
      const agentState = this.agents.get(agentId)
      if (!agentState) { state.agents.delete(agentId); continue }
      try {
        await this.enqueueReconcile(agentState, state)
      } catch (error) {
        this.logWarn(`failed to reconcile agent ${agentId} after config change`, error)
      }
    }
  }

  async ensureAgentMounted(agent, options = {}) {
    if (this.disposed) return
    const workspace = this.resolveWorkspace(agent)
    if (!workspace) return
    const workspaceState = this.ensureWorkspaceLoaded(workspace)
    if (workspaceState.loadPromise) await workspaceState.loadPromise
    if (this.disposed) return
    const liveAgent = this.ctx.get('agents')?.get(agent.id)
    if (liveAgent !== agent) return
    let agentState = this.agents.get(agent.id)
    if (agentState && agentState.agent !== agent) {
      await this.releaseAgent(agent.id)
      agentState = undefined
    }
    if (!agentState) {
      agentState = {
        agent,
        workspaceId: workspace.id,
        servers: new Map(),
        overriddenGlobal: new Set(),
        skipped: new Map(),
        pendingApproval: new Set(),
        lastActivity: Date.now(),
        reconcileTail: Promise.resolve(),
      }
      this.agents.set(agent.id, agentState)
    }
    workspaceState.agents.add(agent.id)
    agentState.lastActivity = Date.now()
    await this.enqueueReconcile(agentState, workspaceState)
  }

  enqueueReconcile(agentState, workspaceState) {
    const run = agentState.reconcileTail.catch(() => {}).then(() => this.reconcileAgent(agentState, workspaceState))
    agentState.reconcileTail = run.catch(() => {})
    return run
  }

  async reconcileAgent(agentState, workspaceState) {
    if (this.disposed) return
    if (this.agents.get(agentState.agent.id) !== agentState) return
    const { mountable, overriddenGlobal, skipped, pendingApproval } = desiredEntries(workspaceState.config, {
      globalNames: this.globalServerNames(),
      globalPriority: this.options.globalPriority,
      isApproved: (entry) => (typeof this.options.isApproved === 'function' ? this.options.isApproved(workspaceState.id, entry) : true),
      isDisabled: (entry) => (typeof this.options.isDisabled === 'function' ? this.options.isDisabled(workspaceState.id, entry) : false),
    })
    agentState.overriddenGlobal = new Set(overriddenGlobal)
    agentState.pendingApproval = new Set(pendingApproval.map((entry) => entry.name))
    agentState.skipped = new Map(skipped.map((entry) => [entry.name, entry.diagnostics
      .filter((item) => item.severity === 'error')
      .map((item) => `${item.code}: ${item.message}`)
      .join('; ')]))
    const desired = new Map(mountable.map((entry) => [entry.name, entry]))

    for (const [name, record] of [...agentState.servers]) {
      const entry = desired.get(name)
      if (entry && entryFingerprint(entry) === record.fingerprint) continue
      agentState.servers.delete(name)
      try { await record.fiber?.dispose() } catch (error) { this.logWarn(`failed to dispose server ${name}`, error) }
    }

    const newlyStarted = []
    for (const [name, entry] of desired) {
      if (agentState.servers.has(name)) continue
      const record = this.startServer(agentState, workspaceState, entry)
      agentState.servers.set(name, record)
      newlyStarted.push(record)
    }
    if (newlyStarted.length > 0) {
      await raceTimeout(Promise.allSettled(newlyStarted.map((record) => record.ready)), this.options.activationWaitMs)
    }
  }

  startServer(agentState, workspaceState, entry) {
    const record = {
      name: entry.name,
      entry,
      fingerprint: entryFingerprint(entry),
      state: 'starting',
      error: undefined,
      fiber: undefined,
      instance: undefined,
      status: undefined,
      ready: undefined,
    }
    const sink = {}
    const inputConfig = toMcpClientConfig(entry)
    let fiber
    try {
      fiber = agentState.agent.ctx.plugin(this.serverPlugin, {
        inputConfig,
        workspaceId: workspaceState.id,
        serverName: entry.name,
        sink,
      })
    } catch (error) {
      record.state = 'error'
      record.error = errorMessage(error)
      record.ready = Promise.resolve(record)
      return record
    }
    record.fiber = fiber
    record.ready = (async () => {
      try {
        await fiber.await()
        if (sink.error) throw sink.error
        if (!sink.instance) throw new Error('MCP server did not mount')
        record.instance = sink.instance
        const status = await sink.instance.ready
        record.status = status
        record.state = 'ready'
      } catch (error) {
        record.state = 'error'
        record.error = errorMessage(error)
        try { await fiber.dispose() } catch { /* ignore */ }
      }
      return record
    })()
    return record
  }

  async releaseAgent(agentId) {
    const state = this.agents.get(agentId)
    if (!state) return
    this.agents.delete(agentId)
    this.workspaces.get(state.workspaceId)?.agents.delete(agentId)
    for (const record of state.servers.values()) {
      try { await record.fiber?.dispose() } catch { /* ignore */ }
    }
    state.servers.clear()
  }

  async releaseIdle() {
    if (this.disposed || !(this.options.idleTimeoutMs > 0)) return
    const now = Date.now()
    for (const [agentId, state] of [...this.agents]) {
      if (state.agent.status !== 'idle') continue
      if (now - state.lastActivity < this.options.idleTimeoutMs) continue
      this.logInfo(`releasing idle MCP servers for agent ${agentId}`)
      await this.releaseAgent(agentId)
    }
  }

  /** Reload one workspace's config from disk and reconcile its agents (used after approvals/config edits). */
  async refresh(workspaceId) {
    if (this.disposed) return
    if (workspaceId === undefined) {
      for (const state of this.workspaces.values()) await this.reloadWorkspace(state)
      return
    }
    const state = this.workspaces.get(workspaceId)
    if (state === undefined) return
    await this.reloadWorkspace(state)
  }

  /** Force a remount of every server for one workspace (used by the panel's retry action). */
  async restart(workspaceId) {
    if (this.disposed) return
    const state = this.workspaces.get(workspaceId)
    if (state === undefined) return
    for (const agentId of [...state.agents]) {
      const agentState = this.agents.get(agentId)
      if (agentState === undefined) { state.agents.delete(agentId); continue }
      for (const record of agentState.servers.values()) {
        try { await record.fiber?.dispose() } catch { /* ignore */ }
      }
      agentState.servers.clear()
    }
    await this.reloadWorkspace(state)
  }

  /** One-shot probe of one approved, mountable server in a workspace (no registration, no process kept). */
  async probe(workspaceId, name) {
    const registry = this.ctx.get('workspaceRegistry')
    const workspace = registry?.get(workspaceId)
    if (workspace === undefined) throw Object.assign(new Error('工作区不存在'), { code: 'workspace-not-found' })
    const rootDir = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
    const config = await this.loadConfig(rootDir)
    const entry = (config.servers ?? []).find((item) => item.name === name)
    if (entry === undefined) throw Object.assign(new Error('服务器不存在'), { code: 'server-not-found' })
    if (!isMountable(entry)) throw Object.assign(new Error('该条目当前不可挂载'), { code: 'not-mountable' })
    if (typeof this.options.isDisabled === 'function' && this.options.isDisabled(workspaceId, entry)) {
      throw Object.assign(new Error('服务器已停用，不能测试连接'), { code: 'not-mountable' })
    }
    if (typeof this.options.isApproved === 'function' && !this.options.isApproved(workspaceId, entry)) {
      throw Object.assign(new Error('服务器尚未批准，不能测试连接'), { code: 'not-approved' })
    }
    if (this.probeHost === undefined) {
      if (typeof this.options.McpClientHost !== 'function') {
        throw Object.assign(new Error('McpClientHost is not available'), { code: 'probe-unavailable' })
      }
      this.probeHost = new this.options.McpClientHost(this.ctx.isolate('mcpClientHost'))
    }
    const resolved = this.probeHost.validate(toMcpClientConfig(entry), ['workspace-mcp', workspaceId, name])
    return this.probeHost.probe(resolved, { timeoutMs: this.options.probeTimeoutMs })
  }

  /** Current runtime view (M3 builds its status surface on this). */
  snapshot() {
    return {
      workspaces: [...this.workspaces.values()].map((state) => ({
        id: state.id,
        rootDir: state.rootDir,
        diagnostics: state.config.diagnostics,
        servers: state.config.servers.map((server) => ({
          name: server.name,
          enabled: server.enabled,
          mountable: isMountable(server),
          transport: server.transport,
          source: server.source,
          diagnostics: server.diagnostics,
          unmapped: server.unmapped,
        })),
      })),
      agents: [...this.agents.values()].map((state) => ({
        agentId: state.agent.id,
        workspaceId: state.workspaceId,
        servers: [...state.servers.values()].map((record) => ({
          name: record.name,
          state: record.state,
          ...(record.error === undefined ? {} : { error: record.error }),
          source: record.entry.source ?? null,
        })),
        overriddenGlobal: [...state.overriddenGlobal],
        pendingApproval: [...state.pendingApproval],
        skipped: Object.fromEntries(state.skipped),
      })),
    }
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const timer of this.retryTimers) clearTimeout(timer)
    this.retryTimers.clear()
    if (this.idleTimer !== undefined) clearInterval(this.idleTimer)
    this.idleTimer = undefined
    for (const state of this.workspaces.values()) {
      if (state.reloadTimer !== undefined) clearTimeout(state.reloadTimer)
      try { state.watcher?.close() } catch { /* ignore */ }
      if (state.poller) {
        for (const [filePath, listener] of state.poller) unwatchFile(filePath, listener)
        state.poller = undefined
      }
    }
    for (const agentId of [...this.agents.keys()]) await this.releaseAgent(agentId)
    this.workspaces.clear()
    for (const disposer of this.listeners) {
      try { disposer() } catch { /* ignore */ }
    }
    this.listeners = []
  }
}
