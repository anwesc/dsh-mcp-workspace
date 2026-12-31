import test from 'node:test'
import assert from 'node:assert/strict'
import { desiredEntries, entryFingerprint, WATCHED_FILES, WorkspaceMcpRuntime } from '../src/runtime.js'
import { createEntry, invalidEntry } from '../src/model.js'

const source = { file: 'inline', key: 'x' }

function server(name, extra = {}) {
  return createEntry({
    name,
    source,
    command: 'node',
    ...extra,
  })
}

test('desiredEntries: only mountable entries and global-name policy', () => {
  const good = server('good')
  const disabled = server('disabled', { enabled: false })
  const broken = invalidEntry('broken', source, 'bad')
  const overridden = server('global-one')
  const { mountable, overriddenGlobal, skipped } = desiredEntries(
    { servers: [good, disabled, broken, overridden] },
    { globalNames: new Set(['global-one']), globalPriority: true },
  )
  assert.deepEqual(mountable.map((entry) => entry.name), ['good'])
  assert.deepEqual(overriddenGlobal, ['global-one'])
  assert.deepEqual(skipped.map((entry) => entry.name), ['disabled', 'broken'])
  assert.deepEqual(desiredEntries({ servers: [good] }, { isApproved: () => false }).pendingApproval.map((entry) => entry.name), ['good'])
  assert.deepEqual(desiredEntries({ servers: [good] }, { isApproved: () => false }).mountable, [])
  const userDisabled = desiredEntries({ servers: [good] }, { isDisabled: (entry) => entry.name === 'good' })
  assert.deepEqual(userDisabled.mountable, [])
  assert.deepEqual(userDisabled.pendingApproval, [])
  assert.deepEqual(userDisabled.skipped.map((entry) => entry.name), ['good'])

  const shadow = desiredEntries(
    { servers: [good, overridden] },
    { globalNames: new Set(['global-one']), globalPriority: false },
  )
  assert.deepEqual(shadow.mountable.map((entry) => entry.name), ['good', 'global-one'])
  assert.deepEqual(shadow.overriddenGlobal, [])
})

test('entryFingerprint changes with mount-relevant fields only', () => {
  const a = server('x', { args: ['a'], env: { K: '1' } })
  const b = server('x', { args: ['a'], env: { K: '1' } })
  const c = server('x', { args: ['b'], env: { K: '1' } })
  assert.equal(entryFingerprint(a), entryFingerprint(b))
  assert.notEqual(entryFingerprint(a), entryFingerprint(c))
  // Non-mount fields do not change the fingerprint.
  const withUnmapped = { ...a, unmapped: [{ field: 'z' }], diagnostics: [{ severity: 'warning', code: 'x', message: 'x' }] }
  assert.equal(entryFingerprint(a), entryFingerprint(withUnmapped))
})

test('WATCHED_FILES covers five configs and two dotenv files', () => {
  assert.deepEqual([...WATCHED_FILES], [
    '.mcp.json',
    '.cursor/mcp.json',
    '.vscode/mcp.json',
    '.codex/config.toml',
    '.dsh/mcp.json',
    '.dsh/.env',
    '.env',
  ])
})

test('WorkspaceMcpRuntime keeps the injected McpClientHost', () => {
  const FakeHost = function FakeHost() {}
  const runtime = new WorkspaceMcpRuntime({}, { McpClientHost: FakeHost })
  assert.equal(runtime.options.McpClientHost, FakeHost)
})
