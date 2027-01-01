import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createWorkspaceMcpApi } from '../src/server.js'
import { TrustStore } from '../src/trust.js'

function invoke(handler, options = {}) {
  const { method = 'GET', url = '/workspace-mcp/api', body, headers = {} } = options
  return new Promise((resolve, reject) => {
    const request = new Readable({ read() {} })
    request.method = method
    request.url = url
    request.headers = { host: '127.0.0.1:54727', ...headers }
    const response = {
      writeHead(status) { this.status = status },
      end(text) {
        resolve({ status: this.status, body: text ? JSON.parse(text) : null })
      },
    }
    Promise.resolve(handler(request, response)).catch(reject)
    if (body !== undefined) request.push(typeof body === 'string' ? body : JSON.stringify(body))
    request.push(null)
  })
}

function setup(options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-server-'))
  const workspaceDir = join(root, 'workspace')
  mkdirSync(join(workspaceDir, '.dsh'), { recursive: true })
  writeFileSync(join(workspaceDir, '.dsh', 'mcp.json'), JSON.stringify({
    mcpServers: {
      probe: { transport: 'stdio', command: 'node', args: ['server.js'] },
    },
  }, null, 2), 'utf8')
  const workspace = { id: 'ws-1', title: 'Test Workspace', defaultEnvironmentId: 'env-1' }
  const calls = { refresh: [], restart: [], probe: [] }
  const ctx = {
    get(name) {
      if (name === 'workspaceRegistry') {
        return {
          get: (id) => (id === workspace.id ? workspace : id === 'ws-2' ? other : undefined),
          list: () => [workspace, other],
          environments: {
            mainDirectory: (id) => (id === 'env-1' ? workspaceDir : join(root, 'other')),
          },
          resolveBySession: (id) => (id === 'session-1' ? workspace : undefined),
        }
      }
      if (name === 'agents') return { get: () => undefined }
      return undefined
    },
  }
  const otherDir = join(root, 'other')
  mkdirSync(otherDir, { recursive: true })
  const other = { id: 'ws-2', title: 'Other', defaultEnvironmentId: 'env-2' }
  const snapshot = { agents: [], workspaces: [] }
  const runtime = {
    options: { globalPriority: true },
    snapshot: () => snapshot,
    globalServerNames: () => new Set(),
    refresh: async (workspaceId) => { calls.refresh.push(workspaceId) },
    restart: async (workspaceId) => { calls.restart.push(workspaceId) },
    probe: async (workspaceId, name) => {
      calls.probe.push([workspaceId, name])
      return { ok: true, toolNames: ['ping'], truncated: false, durationMs: 5, closeConfirmed: true }
    },
    resolveWorkspace: () => workspace,
  }
  const trustStore = new TrustStore({ stateDir: join(root, 'state') })
  const rootPatchPath = options.rootPatchPath ?? join(root, 'cordis.patch.yml')
  const handler = createWorkspaceMcpApi({
    ctx,
    runtime,
    trustStore,
    trustMode: options.trustMode ?? 'prompt',
    inputs: {},
    rootPatchPath,
  })
  return {
    root,
    rootPatchPath,
    workspaceDir,
    otherDir,
    workspace,
    calls,
    trustStore,
    handler,
    snapshot,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

test('api: GET session/all lists pending servers; approve/revoke call runtime.refresh', async () => {
  const env = setup()
  try {
    const all = await invoke(env.handler, { url: '/workspace-mcp/api?all=1' })
    assert.equal(all.status, 200)
    assert.equal(all.body.ok, true)
    assert.equal(all.body.mode, 'prompt')
    assert.equal(all.body.workspaces.length, 2)
    const view = all.body.workspaces.find((item) => item.workspace.id === 'ws-1')
    assert.equal(view.servers.length, 1)
    assert.equal(view.servers[0].name, 'probe')
    assert.equal(view.servers[0].approved, false)
    assert.equal(view.servers[0].status, 'pending')
    assert.equal(view.servers[0].editable, true)
    assert.match(view.nativeContent, /probe/)

    const session = await invoke(env.handler, { url: '/workspace-mcp/api?sessionId=session-1' })
    assert.equal(session.body.workspace.id, 'ws-1')
    assert.equal(session.body.servers[0].status, 'pending')

    const approved = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'approve', workspaceId: 'ws-1', name: 'probe' },
    })
    assert.equal(approved.status, 200)
    assert.equal(approved.body.servers[0].approved, true)
    assert.equal(approved.body.servers[0].status, 'idle')
    assert.deepEqual(env.calls.refresh, ['ws-1'])
    // A real entry gets the stored approval (the placeholder object above is not an entry).
    const entry = {
      name: 'probe',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
      enabled: true,
      source: { file: '.dsh/mcp.json', key: 'mcpServers.probe' },
      diagnostics: [],
      unmapped: [],
    }
    assert.equal(env.trustStore.isApproved('ws-1', entry), true)

    const revoked = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'revoke', workspaceId: 'ws-1', name: 'probe' },
    })
    assert.equal(revoked.body.servers[0].status, 'pending')
    assert.equal(env.trustStore.isApproved('ws-1', entry), false)
    assert.deepEqual(env.calls.refresh, ['ws-1', 'ws-1'])
  } finally {
    env.cleanup()
  }
})

test('api: setEnabled and writeNative edit only .dsh/mcp.json with validation', async () => {
  const env = setup()
  try {
    const disabled = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'setEnabled', workspaceId: 'ws-1', name: 'probe', enabled: false },
    })
    assert.equal(disabled.status, 200)
    assert.equal(disabled.body.servers[0].status, 'disabled')
    const onDisk = JSON.parse(readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8'))
    assert.equal(onDisk.mcpServers.probe.enabled, false)

    const invalid = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'writeNative', workspaceId: 'ws-1', content: '{ nope' },
    })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.body.code, 'invalid-json')
    const afterInvalid = JSON.parse(readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8'))
    assert.equal(afterInvalid.mcpServers.probe.enabled, false)

    const content = JSON.stringify({
      mcpServers: {
        probe: { transport: 'stdio', command: 'node', args: ['server.js'] },
        second: { transport: 'http', url: 'https://example/mcp' },
      },
    }, null, 2)
    const written = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'writeNative', workspaceId: 'ws-1', content },
    })
    assert.equal(written.status, 200)
    assert.deepEqual(written.body.servers.map((server) => server.name).sort(), ['probe', 'second'])
    assert.equal(written.body.servers.find((server) => server.name === 'second').status, 'pending')
    assert.equal(JSON.parse(readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8')).mcpServers.second.url, 'https://example/mcp')
  } finally {
    env.cleanup()
  }
})

test('api: trust auto mode approves without records; origin and action validation', async () => {
  const env = setup({ trustMode: 'auto' })
  try {
    const auto = await invoke(env.handler, { url: '/workspace-mcp/api?all=1' })
    const view = auto.body.workspaces.find((item) => item.workspace.id === 'ws-1')
    assert.equal(view.servers[0].approved, true)
    assert.equal(view.servers[0].status, 'idle')

    const forbidden = await invoke(env.handler, { headers: { origin: 'http://evil.example' } })
    assert.equal(forbidden.status, 403)

    const badAction = await invoke(env.handler, { method: 'POST', body: { action: 'nope' } })
    assert.equal(badAction.status, 400)
    assert.equal(badAction.body.code, 'unknown-action')

    const badMount = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'writeNative', workspaceId: 'ws-1', content: '{"mcpServers":{"bad":{"transport":"sse","url":"x"}}}' },
    })
    assert.equal(badMount.status, 200)
    const approveBad = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'approve', workspaceId: 'ws-1', name: 'bad' },
    })
    assert.equal(approveBad.status, 400)
    assert.equal(approveBad.body.code, 'not-mountable')
  } finally {
    env.cleanup()
  }
})

test('api: probe requires approval and uses the host; retry calls runtime.restart', async () => {
  const env = setup()
  try {
    const denied = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'probe', workspaceId: 'ws-1', name: 'probe' },
    })
    assert.equal(denied.status, 403)
    assert.equal(denied.body.code, 'not-approved')
    assert.deepEqual(env.calls.probe, [])

    await invoke(env.handler, { method: 'POST', body: { action: 'approve', workspaceId: 'ws-1', name: 'probe' } })
    const probedResult = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'probe', workspaceId: 'ws-1', name: 'probe' },
    })
    assert.equal(probedResult.status, 200)
    assert.deepEqual(env.calls.probe, [['ws-1', 'probe']])
    assert.equal(probedResult.body.probe.ok, true)
    assert.equal(probedResult.body.probe.name, 'probe')
    assert.deepEqual(probedResult.body.probe.toolNames, ['ping'])

    const retried = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'retry', workspaceId: 'ws-1' },
    })
    assert.equal(retried.status, 200)
    assert.deepEqual(env.calls.restart, ['ws-1'])
  } finally {
    env.cleanup()
  }
})

test('api: auto mode can disable a read-only source server and persist the override', async () => {
  const env = setup({ trustMode: 'auto' })
  const claudeFile = join(env.workspaceDir, '.mcp.json')
  try {
    writeFileSync(claudeFile, JSON.stringify({
      mcpServers: {
        other: { type: 'stdio', command: 'node', args: ['other.js'] },
      },
    }, null, 2), 'utf8')

    const before = await invoke(env.handler, { url: '/workspace-mcp/api?all=1' })
    const view = before.body.workspaces.find((item) => item.workspace.id === 'ws-1')
    const other = view.servers.find((server) => server.name === 'other')
    assert.equal(other.status, 'idle')
    assert.equal(other.editable, false)
    assert.equal(other.enabled, true)
    assert.equal(other.configEnabled, true)

    const off = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'setEnabled', workspaceId: 'ws-1', name: 'other', enabled: false },
    })
    assert.equal(off.status, 200)
    const otherOff = off.body.servers.find((server) => server.name === 'other')
    assert.equal(otherOff.status, 'disabled')
    assert.equal(otherOff.enabled, false)
    assert.equal(otherOff.userDisabled, true)
    assert.equal(env.trustStore.isDisabled('ws-1', 'other'), true)
    assert.match(readFileSync(claudeFile, 'utf8'), /"other"/)
    assert.deepEqual(JSON.parse(readFileSync(claudeFile, 'utf8')).mcpServers.other.type, 'stdio')

    const on = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'setEnabled', workspaceId: 'ws-1', name: 'other', enabled: true },
    })
    const otherOn = on.body.servers.find((server) => server.name === 'other')
    assert.equal(otherOn.status, 'idle')
    assert.equal(otherOn.userDisabled, false)
    assert.equal(env.trustStore.isDisabled('ws-1', 'other'), false)
  } finally {
    env.cleanup()
  }
})

test('api: global rows migrate to the cwd workspace, clean duplicates globally, and reject unsupported rows', async () => {
  const env = setup()
  const row = (id, name, extra = []) => [
    `    - id: "${id}"`,
    '      name: "@deepseek-ai/dsh-mcp-client"',
    '      config:',
    `        serverName: "${name}"`,
    '        transport: "stdio"',
    `        command: "${name}-mcp"`,
    `        cwd: ${JSON.stringify(env.workspaceDir)}`,
    '        failOnStartupError: false',
    ...extra,
  ].join('\n')
  const patch = [
    '# >>> mist-sdk DSH MCP (managed) >>>',
    '- insert:',
    row('global-migrated', 'migrated'),
    row('global-probe', 'probe'),
    row('global-manual', 'manual', ['        env:', '          API_KEY: "secret-value"']),
    '# <<< mist-sdk DSH MCP (managed) <<<',
    '',
  ].join('\n')
  try {
    writeFileSync(env.rootPatchPath, patch, 'utf8')

    const listed = await invoke(env.handler, { url: '/workspace-mcp/api?globals=1' })
    assert.equal(listed.status, 200)
    const byId = new Map(listed.body.globals.map((item) => [item.id, item]))
    assert.equal(listed.body.globals.length, 3)
    assert.equal(byId.get('global-migrated').workspaceId, 'ws-1')
    assert.equal(byId.get('global-migrated').canMigrate, true)
    assert.equal(byId.get('global-migrated').cwd, env.workspaceDir)
    assert.equal(byId.get('global-probe').canMigrate, false)
    assert.equal(byId.get('global-probe').canCleanGlobal, true)
    assert.equal(byId.get('global-probe').duplicate.source, '.dsh/mcp.json')
    assert.deepEqual(byId.get('global-manual').unsupported, ['env'])
    assert.equal(byId.get('global-manual').canMigrate, false)
    assert.equal(JSON.stringify(listed.body).includes('secret-value'), false)

    const migrated = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'migrateGlobal', id: 'global-migrated' },
    })
    assert.equal(migrated.status, 200)
    assert.equal(migrated.body.migrated, true)
    assert.equal(migrated.body.cleaned, false)
    const native = JSON.parse(readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8'))
    assert.equal(native.mcpServers.migrated.command, 'migrated-mcp')
    assert.equal(native.mcpServers.migrated.cwd, env.workspaceDir)
    assert.equal('serverName' in native.mcpServers.migrated, false)
    assert.deepEqual(env.calls.refresh, ['ws-1'])
    let after = readFileSync(env.rootPatchPath, 'utf8')
    assert.equal(after.includes('global-migrated'), false)
    assert.equal(after.includes('global-probe'), true)

    const nativeBefore = readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8')
    const cleaned = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'migrateGlobal', id: 'global-probe' },
    })
    assert.equal(cleaned.status, 200)
    assert.equal(cleaned.body.cleaned, true)
    assert.equal(cleaned.body.duplicate, true)
    assert.equal(readFileSync(join(env.workspaceDir, '.dsh', 'mcp.json'), 'utf8'), nativeBefore)
    after = readFileSync(env.rootPatchPath, 'utf8')
    assert.equal(after.includes('global-probe'), false)
    assert.equal(after.includes('global-manual'), true)
    assert.match(after, /# >>> mist-sdk DSH MCP \(managed\) >>>/)
    assert.match(after, /# <<< mist-sdk DSH MCP \(managed\) <<</)

    const rejected = await invoke(env.handler, {
      method: 'POST',
      body: { action: 'migrateGlobal', id: 'global-manual' },
    })
    assert.equal(rejected.status, 400)
    assert.equal(rejected.body.code, 'global-unsupported')
  } finally {
    env.cleanup()
  }
})
