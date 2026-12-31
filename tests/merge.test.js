import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeSources } from '../src/merge.js'
import { parseClaude } from '../src/adapters/claude.js'
import { parseCursor } from '../src/adapters/cursor.js'
import { parseVscode } from '../src/adapters/vscode.js'
import { parseCodex } from '../src/adapters/codex.js'
import { parseDsh } from '../src/adapters/dsh-native.js'
import { byName, codes, readFixture } from './helpers.js'

test('mergeSources: later source wins by name and source diagnostics carry file', async () => {
  const sources = [
    { format: 'claude', file: '.mcp.json', ...parseClaude(await readFixture('.mcp.json')) },
    { format: 'cursor', file: '.cursor/mcp.json', ...parseCursor(await readFixture('.cursor/mcp.json')) },
    { format: 'vscode', file: '.vscode/mcp.json', ...parseVscode(await readFixture('.vscode/mcp.json')) },
    { format: 'codex', file: '.codex/config.toml', ...parseCodex(await readFixture('.codex/config.toml')) },
    { format: 'dsh', file: '.dsh/mcp.json', ...parseDsh(await readFixture('.dsh/mcp.json')) },
  ]
  const merged = mergeSources(sources)
  assert.equal(merged.servers.length, 17)
  const shared = byName(merged, 'shared')
  assert.equal(shared.source.file, '.dsh/mcp.json')
  assert.equal(shared.command, 'node')
  assert.deepEqual(shared.args, ['dsh-shared.js', '${PROJECT_ENV}'])
  assert.equal(byName(merged, 'claude-http').source.file, '.mcp.json')
  assert.equal(byName(merged, 'codex-stdio').source.file, '.codex/config.toml')
  assert.deepEqual(merged.diagnostics, [])

  const broken = mergeSources([
    { format: 'claude', file: '.mcp.json', servers: [], diagnostics: parseClaude('{ nope').diagnostics },
  ])
  assert.equal(broken.diagnostics[0].file, '.mcp.json')
  assert.equal(broken.diagnostics[0].code, 'invalid-json')
})

test('mergeSources: a broken higher-priority entry still shadows an older valid one', () => {
  const older = {
    format: 'claude',
    file: '.mcp.json',
    servers: [{
      name: 'x',
      transport: 'stdio',
      enabled: true,
      command: 'old-command',
      source: { file: '.mcp.json', key: 'mcpServers.x' },
      diagnostics: [],
      unmapped: [],
    }],
    diagnostics: [],
  }
  const newer = parseDsh(JSON.stringify({
    mcpServers: { x: { transport: 'stdio', args: ['missing-command'] } },
  }), { file: '.dsh/mcp.json' })
  const merged = mergeSources([older, { format: 'dsh', file: '.dsh/mcp.json', ...newer }])
  const x = byName(merged, 'x')
  assert.equal(x.source.file, '.dsh/mcp.json')
  assert.ok(codes(x).includes('missing-command'))
  assert.equal(x.command, undefined)
})
