import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MIST_BEGIN, MIST_END, readRootGlobalServers, removeRootGlobalServer } from '../src/global-mcp.js'

const block = (rows) => [
  MIST_BEGIN,
  '- insert:',
  ...rows,
  MIST_END,
  '',
].join('\n')

const row = (id, name, extra = []) => [
  `    - id: "${id}"`,
  '      name: "@deepseek-ai/dsh-mcp-client"',
  '      config:',
  `        serverName: "${name}"`,
  '        transport: "stdio"',
  `        command: "${name}-mcp"`,
  '        cwd: "D:/01_Code/mist-sdk"',
  '        failOnStartupError: false',
  ...extra,
].join('\n')

function tempPatch(rows) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-global-'))
  const file = join(dir, 'cordis.patch.yml')
  writeFileSync(file, block(rows), 'utf8')
  return { dir, file }
}

test('global patch: read mist-sdk rows and remove single rows while keeping markers', () => {
  const { dir, file } = tempPatch([row('mist-mcp-bench', 'bench'), row('mist-mcp-serial', 'serial')])
  try {
    const read = readRootGlobalServers({ rootPatchPath: file })
    assert.deepEqual(read.entries.map((entry) => entry.name), ['bench', 'serial'])
    assert.equal(read.entries[0].managedByMistSdk, true)
    assert.equal(read.entries[0].removable, true)
    assert.deepEqual(read.entries[0].unsupported, [])
    assert.equal(read.entries[0].cwd, 'D:/01_Code/mist-sdk')

    removeRootGlobalServer({ rootPatchPath: file }, 'mist-mcp-bench')
    const after = readRootGlobalServers({ rootPatchPath: file })
    assert.deepEqual(after.entries.map((entry) => entry.name), ['serial'])
    const text = readFileSync(file, 'utf8')
    assert.ok(text.includes(MIST_BEGIN))
    assert.ok(text.includes(MIST_END))
    assert.equal(text.includes('mist-mcp-bench'), false)
    assert.match(text, /- insert:\n {4}- id: "mist-mcp-serial"/)

    removeRootGlobalServer({ rootPatchPath: file }, 'mist-mcp-serial')
    const empty = readRootGlobalServers({ rootPatchPath: file })
    assert.deepEqual(empty.entries, [])
    const emptyText = readFileSync(file, 'utf8')
    assert.match(emptyText, /- insert: \[\]/)
    assert.ok(emptyText.includes(MIST_BEGIN))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('global patch: rows outside the managed block are display-only and cannot be removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-global-'))
  const file = join(dir, 'cordis.patch.yml')
  try {
    writeFileSync(file, [
      '- insert:',
      row('outside-row', 'outside'),
      '',
    ].join('\n'), 'utf8')
    const read = readRootGlobalServers({ rootPatchPath: file })
    assert.equal(read.entries.length, 1)
    assert.equal(read.entries[0].removable, false)
    assert.throws(() => removeRootGlobalServer({ rootPatchPath: file }, 'outside-row'), /mist-sdk 受管块/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('global patch: !!js, credentials, OAuth, env and headers are flagged for separate handling', () => {
  const { dir, file } = tempPatch([
    row('js-row', 'js', ['        args: [!!js "process.env.ARGS"]']),
    row('oauth-row', 'oauth', ['        oauth:', '          credentialKey: "oauth-key"']),
    row('cred-row', 'cred', ['        env:', '          TOKEN: "${credential:REF}"']),
    row('header-row', 'header', ['        headers:', '          Authorization: "Bearer literal"']),
  ])
  try {
    const read = readRootGlobalServers({ rootPatchPath: file })
    const byName = new Map(read.entries.map((entry) => [entry.name, entry]))
    assert.ok(byName.get('js').unsupported.includes('js-expression'))
    assert.ok(byName.get('oauth').unsupported.includes('oauth'))
    assert.ok(byName.get('cred').unsupported.includes('credentials'))
    assert.ok(byName.get('header').unsupported.includes('headers'))
    for (const entry of read.entries) assert.equal(entry.removable, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
