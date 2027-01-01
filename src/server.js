/** Same-origin HTTP JSON API for the MCP sidebar tab and settings page. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { loadWorkspaceConfig } from './config.js'
import { readRootGlobalServers, removeRootGlobalServer, resolveRootPatchPath } from './global-mcp.js'
import { fingerprintEntry } from './trust.js'
import { isMountable, isPlainObject, toMcpClientConfig } from './model.js'

const BODY_LIMIT = 256 * 1024
const API_PATH = '/workspace-mcp/api'

class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function loopbackAuthority(authority) {
  if (typeof authority !== 'string' || authority === '') return null
  let url
  try { url = new URL(`http://${authority}`) } catch { return null }
  const host = url.hostname.toLowerCase()
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]' && host !== '::1') return null
  return `${host}:${url.port}`
}

function isTrusted(request) {
  const hostKey = loopbackAuthority(request?.headers?.host)
  if (hostKey === null) return false
  const origin = request?.headers?.origin
  if (origin === undefined || origin === '') return true
  try {
    const url = new URL(origin)
    if (url.protocol === 'dsh-app:') return true
    return loopbackAuthority(url.host) === hostKey
  } catch {
    return false
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(value))
}

function readBody(request) {
  return new Promise((resolvePromise, reject) => {
    let size = 0
    const chunks = []
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(new HttpError(413, 'body-too-large', 'request body too large'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

function entrySummary(entry) {
  return {
    name: entry.name,
    transport: entry.transport,
    enabled: entry.enabled,
    source: entry.source,
    mountable: isMountable(entry),
    fingerprint: fingerprintEntry(entry),
    diagnostics: entry.diagnostics,
    unmapped: entry.unmapped,
    command: typeof entry.command === 'string' ? entry.command : undefined,
    url: typeof entry.url === 'string' ? entry.url : undefined,
    envKeys: entry.env === undefined ? [] : Object.keys(entry.env),
    headerKeys: entry.headers === undefined ? [] : Object.keys(entry.headers),
    argsCount: Array.isArray(entry.args) ? entry.args.length : 0,
    editable: entry.source?.file === '.dsh/mcp.json',
  }
}

/**
 * @param {{
 *   ctx: object,
 *   runtime: import('./runtime.js').WorkspaceMcpRuntime,
 *   trustStore: import('./trust.js').TrustStore,
 *   trustMode: 'prompt'|'auto',
 *   inputs?: Record<string, unknown>,
 *   dshHome?: string,
 *   rootPatchPath?: string,
 * }} options
 */
export function createWorkspaceMcpApi(options) {
  const { ctx, runtime, trustStore, trustMode, inputs = {}, dshHome, rootPatchPath } = options
  const registry = () => ctx.get('workspaceRegistry')
  const workspaceById = (workspaceId) => registry()?.get(workspaceId)

  async function loadFor(workspace) {
    const rootDir = registry().environments.mainDirectory(workspace.defaultEnvironmentId)
    return { rootDir, config: await loadWorkspaceConfig(rootDir, { inputs }) }
  }

  function nativeFile(workspace) {
    const rootDir = registry().environments.mainDirectory(workspace.defaultEnvironmentId)
    return join(rootDir, '.dsh', 'mcp.json')
  }

  function readNativeContent(workspace) {
    const file = nativeFile(workspace)
    try { return existsSync(file) ? readFileSync(file, 'utf8') : '' } catch { return '' }
  }

  function writeNativeContent(workspace, content) {
    const text = String(content ?? '').trim() === '' ? '{}\n' : String(content)
    let parsed
    try { parsed = JSON.parse(text) } catch (error) {
      throw new HttpError(400, 'invalid-json', `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`)
    }
    if (!isPlainObject(parsed)) throw new HttpError(400, 'invalid-root', '顶层必须是 JSON 对象')
    if (parsed.mcpServers !== undefined && !isPlainObject(parsed.mcpServers)) {
      throw new HttpError(400, 'invalid-servers', '"mcpServers" 必须是对象')
    }
    const file = nativeFile(workspace)
    mkdirSync(dirname(file), { recursive: true })
    const temp = `${file}.${process.pid}.tmp`
    writeFileSync(temp, text.endsWith('\n') ? text : `${text}\n`, 'utf8')
    renameSync(temp, file)
  }

  async function describeWorkspace(workspace, snapshot = runtime.snapshot()) {
    const { rootDir, config } = await loadFor(workspace)
    const servers = workspaceServerViews({
      runtime,
      trustStore,
      trustMode,
      workspaceId: workspace.id,
      config,
      snapshot,
    })
    return {
      workspace: { id: workspace.id, title: workspace.title, rootDir },
      servers,
      diagnostics: config.diagnostics,
      nativeContent: readNativeContent(workspace),
    }
  }

  async function workspaceEntries(workspace) {
    const { config } = await loadFor(workspace)
    return config
  }

  const globalOptions = () => ({
    ...(dshHome === undefined ? {} : { dshHome }),
    ...(rootPatchPath === undefined ? {} : { rootPatchPath }),
  })

  function normalizedPath(value) {
    const cleaned = resolve(value).replace(/[\\/]+$/, '')
    return process.platform === 'win32' ? cleaned.toLowerCase() : cleaned
  }

  /** Infer the owning workspace from a global row's cwd; longest matching workspace root wins. */
  function inferWorkspaceByCwd(cwd) {
    if (typeof cwd !== 'string' || cwd.trim() === '') return undefined
    const target = normalizedPath(cwd)
    const matches = []
    for (const workspace of registry()?.list() ?? []) {
      let rootDir
      try {
        rootDir = registry().environments.mainDirectory(workspace.defaultEnvironmentId)
      } catch {
        continue
      }
      if (typeof rootDir !== 'string' || rootDir === '') continue
      const root = normalizedPath(rootDir)
      if (target === root || target.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) matches.push({ workspace, rootDir })
    }
    matches.sort((left, right) => right.rootDir.length - left.rootDir.length)
    return matches[0]
  }

  async function describeGlobals() {
    const scan = readRootGlobalServers(globalOptions())
    const globals = []
    for (const entry of scan.entries) {
      const match = inferWorkspaceByCwd(entry.cwd)
      let duplicate = null
      if (match !== undefined) {
        try {
          const { config } = await loadFor(match.workspace)
          const found = (config.servers ?? []).find((server) => server.name === entry.name)
          if (found !== undefined) duplicate = { source: found.source?.file ?? '', transport: found.transport ?? '' }
        } catch { /* the action re-checks the workspace before writing */ }
      }
      const unsupported = [...entry.unsupported]
      const canAct = entry.removable && unsupported.length === 0 && match !== undefined
      globals.push({
        id: entry.id,
        name: entry.name,
        transport: entry.transport,
        command: entry.command,
        url: entry.url,
        cwd: entry.cwd,
        source: { file: '~/.dsh/cordis.patch.yml', managedBlock: entry.managedByMistSdk },
        workspaceId: match?.workspace.id ?? null,
        workspaceTitle: match?.workspace.title ?? null,
        workspaceRoot: match?.rootDir ?? null,
        duplicate,
        unsupported,
        removable: entry.removable,
        canMigrate: canAct && duplicate === null,
        canCleanGlobal: canAct && duplicate !== null,
      })
    }
    return { globals, diagnostics: scan.diagnostics }
  }

  async function migrateGlobal(payload) {
    const id = typeof payload.id === 'string' ? payload.id : ''
    if (!id) throw new HttpError(400, 'id-required', 'id 必填')
    const scan = readRootGlobalServers(globalOptions())
    const entry = scan.entries.find((item) => item.id === id)
    if (entry === undefined) throw new HttpError(404, 'global-not-found', '全局 MCP 条目不存在')
    if (entry.unsupported.length > 0) {
      throw new HttpError(400, 'global-unsupported', `该全局条目需单独处理：${entry.unsupported.join(', ')}`)
    }
    if (!entry.removable) throw new HttpError(400, 'global-not-removable', '该条目不在 mist-sdk 受管块，不能自动清理')
    const match = inferWorkspaceByCwd(entry.cwd)
    if (match === undefined) throw new HttpError(400, 'workspace-unresolved', '根据 cwd 找不到对应工作区，仅支持展示')
    const { workspace, rootDir } = match
    const { config } = await loadFor(workspace)
    const duplicate = (config.servers ?? []).find((server) => server.name === entry.name)
    if (duplicate !== undefined) {
      removeRootGlobalServer(globalOptions(), id)
      return { cleaned: true, migrated: false, duplicate: true, workspaceId: workspace.id, workspaceTitle: workspace.title, rootDir, name: entry.name }
    }

    const nativeFile = join(rootDir, '.dsh', 'mcp.json')
    let originalNative = null
    let doc = { mcpServers: {} }
    if (existsSync(nativeFile)) {
      let currentText
      try {
        currentText = readFileSync(nativeFile, 'utf8')
      } catch (error) {
        throw new HttpError(400, 'native-unreadable', `无法读取 .dsh/mcp.json：${error instanceof Error ? error.message : String(error)}`)
      }
      try {
        doc = JSON.parse(currentText)
      } catch (error) {
        throw new HttpError(400, 'native-invalid', `工作区的 .dsh/mcp.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`)
      }
      if (!isPlainObject(doc)) throw new HttpError(400, 'native-invalid', '工作区的 .dsh/mcp.json 顶层必须是对象')
      if (doc.mcpServers !== undefined && !isPlainObject(doc.mcpServers)) {
        throw new HttpError(400, 'native-invalid', '工作区的 .dsh/mcp.json 中 mcpServers 必须是对象')
      }
      originalNative = currentText
    }
    if (!isPlainObject(doc.mcpServers)) doc.mcpServers = {}
    const copy = { ...entry.config }
    delete copy.serverName
    doc.mcpServers[entry.name] = copy

    const patchFile = resolveRootPatchPath(globalOptions())
    let originalPatch
    try {
      originalPatch = readFileSync(patchFile, 'utf8')
    } catch { /* reported by removeRootGlobalServer below */ }
    removeRootGlobalServer(globalOptions(), id)
    let wroteNative = false
    try {
      mkdirSync(dirname(nativeFile), { recursive: true })
      const temp = `${nativeFile}.${process.pid}.tmp`
      writeFileSync(temp, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
      renameSync(temp, nativeFile)
      wroteNative = true
      await runtime.refresh(workspace.id)
    } catch (error) {
      try {
        if (wroteNative) {
          if (originalNative !== null) writeFileSync(nativeFile, originalNative, 'utf8')
          else rmSync(nativeFile, { force: true })
        }
      } catch { /* best-effort rollback */ }
      try {
        if (originalPatch !== undefined) writeFileSync(patchFile, originalPatch, 'utf8')
      } catch { /* best-effort rollback */ }
      throw error
    }
    return {
      migrated: true, cleaned: false, duplicate: false,
      workspaceId: workspace.id, workspaceTitle: workspace.title, rootDir,
      name: entry.name, file: '.dsh/mcp.json',
    }
  }

  async function handlePost(payload) {
    const action = payload.action
    if (action === 'migrateGlobal') return await migrateGlobal(payload)
    if (action === 'approve' || action === 'revoke') {
      const workspace = workspaceById(payload.workspaceId)
      if (workspace === undefined) throw new HttpError(404, 'workspace-not-found', '工作区不存在')
      const name = typeof payload.name === 'string' ? payload.name : ''
      if (!name) throw new HttpError(400, 'name-required', 'name 必填')
      if (action === 'approve') {
        const entry = (await workspaceEntries(workspace)).servers.find((item) => item.name === name)
        if (entry === undefined) throw new HttpError(404, 'server-not-found', '服务器不存在')
        if (!isMountable(entry)) throw new HttpError(400, 'not-mountable', '该条目当前不可挂载（存在错误或已停用）')
        trustStore.approve(workspace.id, entry)
      } else {
        trustStore.revoke(workspace.id, name)
      }
      await runtime.refresh(workspace.id)
      return await describeWorkspace(workspace)
    }
    if (action === 'setEnabled') {
      const workspace = workspaceById(payload.workspaceId)
      if (workspace === undefined) throw new HttpError(404, 'workspace-not-found', '工作区不存在')
      const name = typeof payload.name === 'string' ? payload.name : ''
      if (!name) throw new HttpError(400, 'name-required', 'name 必填')
      const enabled = payload.enabled === true
      const entry = (await workspaceEntries(workspace)).servers.find((item) => item.name === name)
      if (entry === undefined) throw new HttpError(404, 'server-not-found', '服务器不存在')
      if (entry.source?.file === '.dsh/mcp.json') {
        const file = nativeFile(workspace)
        let parsed
        try {
          parsed = JSON.parse(readFileSync(file, 'utf8'))
        } catch (error) {
          throw new HttpError(400, 'native-unreadable', `无法读取 .dsh/mcp.json：${error instanceof Error ? error.message : String(error)}`)
        }
        const raw = parsed?.mcpServers?.[name]
        if (!isPlainObject(raw)) throw new HttpError(404, 'native-entry-not-found', '只有 .dsh/mcp.json 里的条目可在这里启停')
        raw.enabled = enabled
        writeNativeContent(workspace, `${JSON.stringify(parsed, null, 2)}\n`)
        trustStore.setDisabled(workspace.id, name, false)
      } else {
        if (enabled && entry.enabled === false) {
          throw new HttpError(400, 'read-only-disabled', '该来源的 enabled=false 是只读配置，无法在这里启用')
        }
        trustStore.setDisabled(workspace.id, name, !enabled)
      }
      await runtime.refresh(workspace.id)
      return await describeWorkspace(workspace)
    }
    if (action === 'writeNative') {
      const workspace = workspaceById(payload.workspaceId)
      if (workspace === undefined) throw new HttpError(404, 'workspace-not-found', '工作区不存在')
      writeNativeContent(workspace, payload.content)
      await runtime.refresh(workspace.id)
      return await describeWorkspace(workspace)
    }
    if (action === 'probe') {
      const workspace = workspaceById(payload.workspaceId)
      if (workspace === undefined) throw new HttpError(404, 'workspace-not-found', '工作区不存在')
      const name = typeof payload.name === 'string' ? payload.name : ''
      if (!name) throw new HttpError(400, 'name-required', 'name 必填')
      const entry = (await workspaceEntries(workspace)).servers.find((item) => item.name === name)
      if (entry === undefined) throw new HttpError(404, 'server-not-found', '服务器不存在')
      if (!isMountable(entry)) throw new HttpError(400, 'not-mountable', '该条目当前不可挂载')
      if (trustStore.isDisabled(workspace.id, name)) throw new HttpError(400, 'disabled', '服务器已停用，不能测试连接')
      if (trustMode !== 'auto' && !trustStore.isApproved(workspace.id, entry)) {
        throw new HttpError(403, 'not-approved', '服务器尚未批准，不能测试连接')
      }
      let probe
      try {
        probe = await runtime.probe(workspace.id, name)
      } catch (error) {
        if (error?.code === 'not-approved') throw new HttpError(403, 'not-approved', error.message)
        if (error?.code === 'not-mountable') throw new HttpError(400, 'not-mountable', error.message)
        if (error?.code === 'probe-unavailable') throw new HttpError(500, 'probe-unavailable', error.message)
        throw error
      }
      return { ...(await describeWorkspace(workspace)), probe: { name, ...probe } }
    }
    if (action === 'retry') {
      const workspace = workspaceById(payload.workspaceId)
      if (workspace === undefined) throw new HttpError(404, 'workspace-not-found', '工作区不存在')
      await runtime.restart(workspace.id)
      return await describeWorkspace(workspace)
    }
    throw new HttpError(400, 'unknown-action', '未知操作')
  }

  return async function api(request, response) {
    if (!isTrusted(request)) return sendJson(response, 403, { ok: false, error: 'forbidden origin' })
    const method = String(request?.method ?? 'GET').toUpperCase()
    try {
      if (method === 'GET') {
        const url = new URL(request.url || '/', 'http://localhost')
        const snapshot = runtime.snapshot()
        if (url.searchParams.get('globals') === '1') {
          return sendJson(response, 200, { ok: true, mode: trustMode, ...(await describeGlobals()) })
        }
        if (url.searchParams.get('all') === '1') {
          const workspaces = await Promise.all((registry()?.list() ?? []).map(async (workspace) => {
            try { return await describeWorkspace(workspace, snapshot) } catch (error) {
              return {
                workspace: {
                  id: workspace.id,
                  title: workspace.title,
                  rootDir: (() => { try { return registry().environments.mainDirectory(workspace.defaultEnvironmentId) } catch { return '' } })(),
                },
                servers: [],
                diagnostics: [{
                  severity: 'error',
                  code: 'load-failed',
                  message: error instanceof Error ? error.message : String(error),
                }],
                nativeContent: '',
              }
            }
          }))
          return sendJson(response, 200, { ok: true, mode: trustMode, workspaces })
        }
        const sessionId = url.searchParams.get('sessionId')
        let workspace
        if (sessionId) {
          const agent = ctx.get('agents')?.get(sessionId)
          workspace = agent !== undefined ? runtime.resolveWorkspace(agent) : registry()?.resolveBySession(sessionId)
        }
        if (workspace === undefined) {
          return sendJson(response, 200, { ok: true, mode: trustMode, workspace: null, servers: [], diagnostics: [], nativeContent: '' })
        }
        return sendJson(response, 200, { ok: true, mode: trustMode, ...(await describeWorkspace(workspace, snapshot)) })
      }
      if (method !== 'POST') return sendJson(response, 405, { ok: false, error: 'method not allowed' })
      let payload
      try {
        payload = JSON.parse(await readBody(request) || '{}')
      } catch (error) {
        if (error instanceof HttpError) throw error
        throw new HttpError(400, 'invalid-json', '请求体不是合法 JSON')
      }
      if (!isPlainObject(payload)) throw new HttpError(400, 'invalid-body', '请求体必须是对象')
      const result = await handlePost(payload)
      return sendJson(response, 200, { ok: true, mode: trustMode, ...result })
    } catch (error) {
      if (error instanceof HttpError) return sendJson(response, error.status, { ok: false, code: error.code, error: error.message })
      return sendJson(response, 500, { ok: false, code: 'internal', error: error instanceof Error ? error.message : String(error) })
    }
  }
}

export { API_PATH }

/**
 * Compute the per-server view shared by the HTTP API and the agent status tool.
 * @param {{
 *   runtime: import('./runtime.js').WorkspaceMcpRuntime,
 *   trustStore: import('./trust.js').TrustStore,
 *   trustMode: 'prompt'|'auto',
 *   workspaceId: string,
 *   config: { servers: object[] },
 *   snapshot?: object,
 * }} options
 */
export function workspaceServerViews(options) {
  const { runtime, trustStore, trustMode, workspaceId, config, snapshot = runtime.snapshot() } = options
  const agentRows = snapshot.agents.filter((agent) => agent.workspaceId === workspaceId)
  const globalNames = runtime.globalServerNames()
  return (config.servers ?? []).map((entry) => {
    const summary = entrySummary(entry)
    const configEnabled = entry.enabled !== false
    const userDisabled = trustStore.isDisabled(workspaceId, entry.name)
    const enabled = configEnabled && !userDisabled
    const approved = trustMode === 'auto' || trustStore.isApproved(workspaceId, entry)
    const records = agentRows.flatMap((agent) => agent.servers
      .filter((server) => server.name === entry.name)
      .map((server) => ({ agentId: agent.agentId, state: server.state, ...(server.error === undefined ? {} : { error: server.error }) })))
    let status
    if (!enabled) status = 'disabled'
    else if (!summary.mountable) status = 'error'
    else if (runtime.options.globalPriority && globalNames.has(entry.name)) status = 'global'
    else if (!approved) status = 'pending'
    else if (records.some((record) => record.state === 'ready')) status = 'connected'
    else if (records.some((record) => record.state === 'error')) status = 'error'
    else if (records.some((record) => record.state === 'starting')) status = 'starting'
    else status = 'idle'
    return { ...summary, enabled, configEnabled, userDisabled, approved, status, agents: records }
  })
}
