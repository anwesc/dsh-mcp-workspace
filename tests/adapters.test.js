import test from 'node:test'
import assert from 'node:assert/strict'
import { parseClaude } from '../src/adapters/claude.js'
import { parseCursor } from '../src/adapters/cursor.js'
import { parseVscode } from '../src/adapters/vscode.js'
import { parseCodex } from '../src/adapters/codex.js'
import { parseDsh } from '../src/adapters/dsh-native.js'
import { createEntry, isMountable, toMcpClientConfig } from '../src/model.js'
import { byName, codes, readFixture } from './helpers.js'

test('claude: maps stdio/http, flags sse, invalid name and unmapped fields', async () => {
  const result = parseClaude(await readFixture('.mcp.json'))
  assert.deepEqual(result.diagnostics, [])

  const shared = byName(result, 'shared')
  assert.equal(shared.transport, 'stdio')
  assert.equal(shared.command, 'node')
  assert.deepEqual(shared.args, ['claude-shared.js', '${SHARED_TOKEN}'])
  assert.deepEqual(shared.env, { TOKEN: '${SHARED_TOKEN}' })
  assert.equal(shared.cwd, '.')
  assert.equal(shared.source.file, '.mcp.json')
  assert.equal(shared.source.key, 'mcpServers.shared')
  assert.deepEqual(shared.diagnostics, [])
  assert.equal(shared.unmapped.length, 0)
  assert.equal(isMountable(shared), true)

  const http = byName(result, 'claude-http')
  assert.equal(http.transport, 'streamable-http')
  assert.equal(http.url, 'https://claude.example/mcp')
  assert.deepEqual(http.headers, { 'X-Token': '${SHARED_TOKEN}' })
  assert.equal(isMountable(http), true)

  const sse = byName(result, 'claude-sse')
  assert.equal(sse.transport, 'sse')
  assert.ok(codes(sse).includes('unsupported-transport'))
  assert.equal(isMountable(sse), false)

  const badName = byName(result, 'bad name!')
  assert.ok(codes(badName).includes('invalid-name'))
  assert.equal(isMountable(badName), false)

  const withEnvFile = byName(result, 'claude-cursor-only')
  assert.deepEqual(withEnvFile.unmapped.map((item) => item.field), ['envFile'])
  assert.ok(codes(withEnvFile).includes('unmapped-field'))
  assert.equal(isMountable(withEnvFile), true)

  // `type: http` normalizes; missing container is empty, not an error.
  assert.deepEqual(parseClaude('{}').servers, [])
  const broken = parseClaude('{ nope')
  assert.equal(broken.servers.length, 0)
  assert.equal(broken.diagnostics[0].code, 'invalid-json')
})

test('cursor: command/url entries, envFile listed as unmapped', async () => {
  const result = parseCursor(await readFixture('.cursor/mcp.json'))
  assert.deepEqual(result.diagnostics, [])

  const stdio = byName(result, 'cursor-stdio')
  assert.equal(stdio.transport, 'stdio')
  assert.equal(stdio.command, 'uvx')
  assert.deepEqual(stdio.args, ['mcp-server-git'])
  assert.deepEqual(stdio.env, { GIT_TOKEN: '${CRED_VAR}' })
  assert.deepEqual(stdio.unmapped.map((item) => item.field), ['envFile'])
  assert.ok(codes(stdio).includes('unmapped-field'))
  assert.equal(isMountable(stdio), true)

  const http = byName(result, 'cursor-http')
  assert.equal(http.transport, 'streamable-http')
  assert.equal(http.url, 'https://cursor.example/mcp')
  assert.deepEqual(http.headers, { Authorization: 'Bearer ${CRED_VAR}' })
  assert.equal(isMountable(http), true)
})

test('vscode: servers container, inputs root ignored, sse unsupported', async () => {
  const result = parseVscode(await readFixture('.vscode/mcp.json'))
  assert.deepEqual(result.diagnostics, [])
  assert.equal(byName(result, 'vscode-input').transport, 'streamable-http')
  assert.deepEqual(byName(result, 'vscode-input').headers, { Authorization: 'Bearer ${input:apiKey}' })
  assert.equal(byName(result, 'vscode-input').source.key, 'servers.vscode-input')

  const stdio = byName(result, 'vscode-stdio')
  assert.equal(stdio.transport, 'stdio')
  assert.deepEqual(stdio.env, { KEY: '${PROJECT_ENV}' })
  assert.deepEqual(stdio.unmapped.map((item) => item.field), ['envFile'])
  assert.equal(isMountable(stdio), true)

  const sse = byName(result, 'vscode-sse')
  assert.ok(codes(sse).includes('unsupported-transport'))
  assert.equal(isMountable(sse), false)
})

test('codex: TOML fields, env_vars, bearer header, timeouts, unmapped keys', async () => {
  const result = parseCodex(await readFixture('.codex/config.toml'))
  assert.deepEqual(result.diagnostics, [])

  const stdio = byName(result, 'codex-stdio')
  assert.equal(stdio.transport, 'stdio')
  assert.equal(stdio.enabled, false)
  assert.deepEqual(stdio.env, {
    EXPLICIT: 'value',
    CODEX_FORWARDED: '${CODEX_FORWARDED}',
  })
  assert.equal(stdio.startupTimeoutMs, 1500)
  assert.equal(stdio.toolCallTimeoutMs, 60000)
  assert.equal(stdio.cwd, '.')
  assert.deepEqual(stdio.unmapped.map((item) => item.field), ['unknown_knob'])
  assert.ok(codes(stdio).includes('unmapped-field'))
  assert.equal(isMountable(stdio), false)

  const http = byName(result, 'codex-http')
  assert.equal(http.transport, 'streamable-http')
  assert.equal(http.url, 'https://codex.example/mcp')
  assert.deepEqual(http.headers, {
    'X-Other': '1',
    Authorization: 'Bearer ${CODEX_TOKEN}',
  })
  assert.equal(isMountable(http), true)

  const bad = parseCodex('[mcp_servers.x\n')
  assert.equal(bad.servers.length, 0)
  assert.equal(bad.diagnostics[0].code, 'invalid-toml')
})

test('dsh native: transport/type normalization and option pass-through', async () => {
  const result = parseDsh(await readFixture('.dsh/mcp.json'))
  assert.deepEqual(result.diagnostics, [])

  const shared = byName(result, 'shared')
  assert.equal(shared.transport, 'stdio')
  assert.deepEqual(shared.reconnect, { enabled: false })
  assert.equal(shared.toolLoading, 'on-demand')
  assert.equal(shared.toolCallTimeoutMs, 1234)
  assert.deepEqual(shared.unmapped.map((item) => item.field), ['unexpectedField'])

  const http = byName(result, 'dsh-http')
  assert.equal(http.transport, 'streamable-http')
  assert.deepEqual(http.oauth, { credentialKey: 'oauth-key-ref' })

  const cred = byName(result, 'dsh-cred')
  assert.equal(cred.transport, 'streamable-http')
  assert.equal(cred.headers.Authorization, 'Bearer ${credential:my-ref}')

  const broken = byName(result, 'dsh-broken')
  assert.ok(codes(broken).includes('missing-command'))
  assert.equal(isMountable(broken), false)
  assert.equal(isMountable(byName(result, 'dsh-disabled')), false)
})

test('model: invalid fields, conflicting transport fields, toMcpClientConfig', () => {
  const source = { file: 'inline', key: 'x' }
  const entry = createEntry({
    name: 'x',
    source,
    command: 'node',
    args: ['a'],
    env: { A: '1' },
    url: 'https://example/mcp',
    headers: { H: '1' },
    enabled: true,
  })
  assert.equal(entry.transport, 'streamable-http')
  assert.ok(entry.diagnostics.some((item) => item.code === 'unused-field' && item.field === 'command'))
  assert.equal(entry.unmapped.length, 0)
  assert.equal(isMountable(entry), true)

  const config = toMcpClientConfig(entry)
  assert.deepEqual(config, {
    transport: 'streamable-http',
    serverName: 'x',
    url: 'https://example/mcp',
    headers: { H: '1' },
  })

  const stdio = createEntry({
    name: 'y',
    source,
    command: 'node',
    args: ['--x'],
    env: { A: '1' },
    cwd: '.',
    toolLoading: 'on-demand',
    toolCallTimeoutMs: 500,
    reconnect: { enabled: false },
    unexpected: true,
    unmapped: [{ field: 'unexpected', value: true }],
  })
  assert.equal(stdio.transport, 'stdio')
  assert.equal(isMountable(stdio), true)
  assert.deepEqual(stdio.unmapped, [{ field: 'unexpected', value: true }])
  const stdioConfig = toMcpClientConfig(stdio)
  assert.equal(stdioConfig.command, 'node')
  assert.deepEqual(stdioConfig.args, ['--x'])
  assert.equal(stdioConfig.toolLoading, 'on-demand')
  assert.equal(stdioConfig.toolCallTimeoutMs, 500)
  assert.equal(stdioConfig.enabled, undefined)
  assert.equal(stdioConfig.diagnostics, undefined)

  const badTypes = createEntry({
    name: 'bad',
    source,
    command: 'node',
    args: ['ok', 2],
    env: { A: 1 },
    headers: { H: 'ok' },
    cwd: 3,
    toolCallTimeoutMs: -1,
  })
  assert.ok(codes(badTypes).includes('invalid-field'))
  assert.deepEqual(badTypes.args, ['ok'])
  assert.deepEqual(badTypes.env, {})
  const fields = badTypes.diagnostics.filter((item) => item.code === 'invalid-field').map((item) => item.field)
  for (const expected of ['args[1]', 'env.A', 'cwd', 'toolCallTimeoutMs']) {
    assert.ok(fields.includes(expected), `missing invalid-field for ${expected}`)
  }

  const stdioOauth = createEntry({
    name: 'oauth-on-stdio',
    source,
    transport: 'stdio',
    serverName: 'ignored',
    command: 'node',
    oauth: { credentialKey: 'ref' },
  })
  assert.ok(stdioOauth.diagnostics.some((item) => item.code === 'unused-field' && item.field === 'oauth'))
  assert.equal(toMcpClientConfig(stdioOauth).oauth, undefined)
})
