import test from 'node:test'
import assert from 'node:assert/strict'
import { parseWorkspaceConfig, loadWorkspaceConfig } from '../src/config.js'
import { isMountable } from '../src/model.js'
import {
  FIXTURE_CREDENTIALS,
  FIXTURE_ENV,
  FIXTURE_INPUTS,
  byName,
  codes,
  readFixtureMap,
} from './helpers.js'

async function loadFixtureResult(overrides = {}) {
  const files = await readFixtureMap()
  return parseWorkspaceConfig({ ...files, ...overrides }, {
    env: FIXTURE_ENV,
    credentials: FIXTURE_CREDENTIALS,
    inputs: FIXTURE_INPUTS,
  })
}

test('workspace: merges five formats, resolves variables, isolates bad entries', async () => {
  const result = await loadFixtureResult()
  assert.equal(result.servers.length, 17)
  assert.deepEqual(result.diagnostics, [])

  const shared = byName(result, 'shared')
  assert.equal(shared.source.file, '.dsh/mcp.json')
  assert.equal(shared.transport, 'stdio')
  assert.equal(shared.command, 'node')
  assert.deepEqual(shared.args, ['dsh-shared.js', 'dsh-dotenv-wins'])
  assert.deepEqual(shared.env, {
    A: 'dsh-env-value',
    B: 'dsh-dotenv-wins',
    C: 'process-env-value',
    D: 'cred-value',
  })
  assert.deepEqual(shared.reconnect, { enabled: false })
  assert.equal(shared.toolLoading, 'on-demand')
  assert.equal(shared.toolCallTimeoutMs, 1234)
  assert.deepEqual(shared.unmapped, [{ field: 'unexpectedField', value: 1 }])
  assert.ok(codes(shared).includes('unmapped-field'))
  assert.equal(shared.expandTemplates, undefined)
  assert.equal(isMountable(shared), true)

  const claudeHttp = byName(result, 'claude-http')
  assert.deepEqual(claudeHttp.headers, { 'X-Token': 'shared-secret' })
  assert.equal(isMountable(claudeHttp), true)

  const cursorStdio = byName(result, 'cursor-stdio')
  assert.deepEqual(cursorStdio.env, { GIT_TOKEN: 'cursor-secret' })
  assert.deepEqual(cursorStdio.unmapped.map((item) => item.field), ['envFile'])
  assert.ok(codes(cursorStdio).includes('unmapped-field'))
  assert.equal(isMountable(cursorStdio), true)

  const cursorHttp = byName(result, 'cursor-http')
  assert.deepEqual(cursorHttp.headers, { Authorization: 'Bearer cursor-secret' })

  const vscodeInput = byName(result, 'vscode-input')
  assert.deepEqual(vscodeInput.headers, { Authorization: 'Bearer input-secret' })
  assert.equal(isMountable(vscodeInput), true)

  const vscodeStdio = byName(result, 'vscode-stdio')
  assert.deepEqual(vscodeStdio.env, { KEY: 'dsh-dotenv-wins' })
  assert.ok(codes(vscodeStdio).includes('unmapped-field'))

  const codexStdio = byName(result, 'codex-stdio')
  assert.equal(codexStdio.enabled, false)
  assert.deepEqual(codexStdio.env, {
    EXPLICIT: 'value',
    CODEX_FORWARDED: 'codex-forward-value',
  })
  assert.equal(codexStdio.startupTimeoutMs, 1500)
  assert.equal(codexStdio.toolCallTimeoutMs, 60000)
  assert.equal(isMountable(codexStdio), false)

  const codexHttp = byName(result, 'codex-http')
  assert.deepEqual(codexHttp.headers, {
    'X-Other': '1',
    Authorization: 'Bearer codex-secret',
  })
  assert.equal(isMountable(codexHttp), true)

  const dshHttp = byName(result, 'dsh-http')
  assert.deepEqual(dshHttp.oauth, { credentialKey: 'oauth-key-ref' })
  assert.equal(dshHttp.transport, 'streamable-http')
  assert.equal(isMountable(dshHttp), true)

  const dshCred = byName(result, 'dsh-cred')
  assert.equal(dshCred.expandTemplates, true)
  assert.deepEqual(dshCred.headers, { Authorization: 'Bearer ${credential:my-ref}' })
  assert.equal(isMountable(dshCred), true)

  assert.ok(codes(byName(result, 'claude-sse')).includes('unsupported-transport'))
  assert.ok(codes(byName(result, 'vscode-sse')).includes('unsupported-transport'))
  assert.equal(isMountable(byName(result, 'claude-sse')), false)
  assert.equal(isMountable(byName(result, 'vscode-sse')), false)

  assert.ok(codes(byName(result, 'bad name!')).includes('invalid-name'))
  assert.ok(codes(byName(result, 'dsh-broken')).includes('missing-command'))
  assert.equal(isMountable(byName(result, 'dsh-disabled')), false)

  const missing = byName(result, 'missing-var')
  const missingDiagnostics = missing.diagnostics.filter((item) => item.code === 'missing-variable')
  assert.equal(missingDiagnostics.length, 1)
  assert.equal(missingDiagnostics[0].field, 'env.X')
  assert.equal(missing.env.X, '${NOT_DEFINED_ANYWHERE}')
  assert.equal(isMountable(missing), false)
})

test('workspace: broken higher-priority entry shadows lower source', async () => {
  const result = await loadFixtureResult({
    '.dsh/mcp.json': JSON.stringify({
      mcpServers: {
        shared: { transport: 'stdio', args: ['no-command.js'] },
        only: { transport: 'stdio', command: 'node' },
      },
    }),
  })
  const shared = byName(result, 'shared')
  assert.equal(shared.source.file, '.dsh/mcp.json')
  assert.ok(codes(shared).includes('missing-command'))
  assert.equal(isMountable(shared), false)
  assert.equal(isMountable(byName(result, 'only')), true)
  // Other formats' non-shared servers still merge normally.
  assert.equal(isMountable(byName(result, 'claude-http')), true)
})

test('workspace: a broken file only affects its own entries', async () => {
  const files = await readFixtureMap()
  const result = parseWorkspaceConfig({
    ...files,
    '.mcp.json': '{ broken json',
  }, { env: FIXTURE_ENV, credentials: FIXTURE_CREDENTIALS, inputs: FIXTURE_INPUTS })
  assert.equal(byName(result, 'claude-http'), undefined)
  assert.equal(isMountable(byName(result, 'cursor-stdio')), true)
  assert.equal(result.diagnostics.length, 1)
  assert.equal(result.diagnostics[0].code, 'invalid-json')
  assert.equal(result.diagnostics[0].file, '.mcp.json')
})

test('loadWorkspaceConfig: injected reader, missing files, credentials and read errors', async () => {
  const files = await readFixtureMap()
  const readFile = async (path) => {
    const normalized = path.replaceAll('\\', '/')
    for (const [name, content] of Object.entries(files)) {
      if (normalized.endsWith(`/${name}`)) return content
    }
    const error = new Error('missing')
    error.code = 'ENOENT'
    throw error
  }
  const loaded = await loadWorkspaceConfig('/workspace', {
    readFile,
    env: FIXTURE_ENV,
    credentials: FIXTURE_CREDENTIALS,
    inputs: FIXTURE_INPUTS,
  })
  assert.equal(loaded.servers.length, 17)
  assert.deepEqual(byName(loaded, 'shared').env, {
    A: 'dsh-env-value',
    B: 'dsh-dotenv-wins',
    C: 'process-env-value',
    D: 'cred-value',
  })
  assert.deepEqual(loaded.diagnostics, [])

  const failing = async (path) => {
    if (path.replaceAll('\\', '/').endsWith('/.mcp.json')) {
      const error = new Error('denied')
      error.code = 'EACCES'
      throw error
    }
    const error = new Error('missing')
    error.code = 'ENOENT'
    throw error
  }
  const withError = await loadWorkspaceConfig('/workspace', {
    readFile: failing,
    env: {},
    credentials: {},
    dshHome: '/dsh',
  })
  assert.equal(withError.servers.length, 0)
  assert.equal(withError.diagnostics[0].code, 'unreadable-file')
  assert.equal(withError.diagnostics[0].file, '.mcp.json')
})
