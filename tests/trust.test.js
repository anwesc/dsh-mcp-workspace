import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TrustStore, fingerprintEntry } from '../src/trust.js'
import { createEntry } from '../src/model.js'

const source = { file: '.dsh/mcp.json', key: 'mcpServers.x' }
function entry(command = 'node') {
  return createEntry({ name: 'x', source, transport: 'stdio', command, args: ['a.js'], env: { K: 'v' } })
}

test('fingerprintEntry: stable, changes with mount fields and name', () => {
  assert.equal(fingerprintEntry(entry()), fingerprintEntry(entry()))
  assert.notEqual(fingerprintEntry(entry()), fingerprintEntry(entry('other')))
  const changed = createEntry({ name: 'x', source, transport: 'stdio', command: 'node', args: ['b.js'], env: { K: 'v' } })
  assert.notEqual(fingerprintEntry(entry()), fingerprintEntry(changed))
  const withNoise = { ...entry(), diagnostics: [{ severity: 'warning', code: 'w', message: 'w' }], unmapped: [{ field: 'z' }] }
  assert.equal(fingerprintEntry(entry()), fingerprintEntry(withNoise))
})

test('TrustStore: approve/revoke persisted per workspace and bound to fingerprint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-trust-'))
  try {
    const store = new TrustStore({ stateDir: dir })
    const first = entry()
    assert.equal(store.isApproved('ws1', first), false)
    const record = store.approve('ws1', first)
    assert.equal(record.fingerprint, fingerprintEntry(first))
    assert.equal(store.isApproved('ws1', first), true)
    assert.equal(store.isApproved('ws2', first), false)
    assert.equal(store.isApproved('ws1', entry('changed')), false)

    const reloaded = new TrustStore({ stateDir: dir })
    assert.equal(reloaded.isApproved('ws1', first), true)
    assert.equal(reloaded.revoke('ws1', 'x'), true)
    assert.equal(reloaded.revoke('ws1', 'x'), false)
    assert.equal(reloaded.isApproved('ws1', first), false)
    assert.deepEqual(new TrustStore({ stateDir: dir }).list('ws1'), {})
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('TrustStore: corrupt file starts empty', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-trust-'))
  try {
    const file = join(dir, 'approvals.json')
    writeFileSync(file, '{ broken', 'utf8')
    const store = new TrustStore({ stateDir: dir, file })
    assert.deepEqual(store.list('ws'), {})
    assert.equal(store.isApproved('ws', entry()), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('TrustStore: disable overrides persist per workspace and can be cleared', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-workspace-trust-'))
  try {
    const store = new TrustStore({ stateDir: dir })
    assert.equal(store.isDisabled('ws1', 'x'), false)
    store.setDisabled('ws1', 'x', true)
    assert.equal(store.isDisabled('ws1', 'x'), true)
    assert.equal(store.isDisabled('ws2', 'x'), false)
    assert.deepEqual(store.listDisabled('ws1'), { x: true })

    const reloaded = new TrustStore({ stateDir: dir })
    assert.equal(reloaded.isDisabled('ws1', 'x'), true)

    reloaded.setDisabled('ws1', 'x', false)
    assert.equal(reloaded.isDisabled('ws1', 'x'), false)
    assert.deepEqual(reloaded.listDisabled('ws1'), {})
    assert.equal(new TrustStore({ stateDir: dir }).isDisabled('ws1', 'x'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
