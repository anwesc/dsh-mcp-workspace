import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCredentialsYaml,
  parseDotEnv,
  resolveEntryVariables,
} from '../src/variables.js'
import { createEntry } from '../src/model.js'

const source = { file: 'inline', key: 'x' }

test('parseDotEnv: comments, export, quotes, and inline comments', () => {
  const parsed = parseDotEnv([
    '# comment',
    'PLAIN=value',
    'export EXPORTED=yes',
    'SPACED = hello world ',
    'INLINE=value # trailing comment',
    'QUOTED="quoted value \\n next"',
    'QUOTED_COMMENT="quoted" # ignored',
    "SINGLE='single $value'",
    'EMPTY=',
    'not a valid line',
  ].join('\n'))
  assert.deepEqual(parsed, {
    PLAIN: 'value',
    EXPORTED: 'yes',
    SPACED: 'hello world',
    INLINE: 'value',
    QUOTED: 'quoted value \n next',
    QUOTED_COMMENT: 'quoted',
    SINGLE: 'single $value',
    EMPTY: '',
  })
})

test('parseCredentialsYaml: refs map and legacy flat layout', () => {
  const yaml = [
    'version: 1',
    'refs:',
    '  CRED_ONLY: cred-value',
    '  NUMERIC: 123',
    'records:',
    '  owner/id:',
    '    kind: grant',
    '    payload:',
    '      type: oauth',
  ].join('\n')
  assert.deepEqual(parseCredentialsYaml(yaml), { CRED_ONLY: 'cred-value' })
  assert.deepEqual(parseCredentialsYaml('A_KEY: flat\nB_KEY: also-flat\n'), { A_KEY: 'flat', B_KEY: 'also-flat' })
  assert.deepEqual(parseCredentialsYaml('version: 1\n'), {})
  assert.deepEqual(parseCredentialsYaml('not: [valid'), {})
  assert.deepEqual(parseCredentialsYaml(''), {})
})

test('resolveEntryVariables: precedence dotenvDsh > dotenv > env > credentials', () => {
  const entry = createEntry({
    name: 'x',
    source,
    command: 'echo',
    args: ['${PROJECT_ENV}', '${DOTENV_ONLY}', '${PROCESS_ENV}', '${CRED_ONLY}'],
    env: {
      B: '${PROJECT_ENV}',
      C: '${PROCESS_ENV}',
      D: '${CRED_ONLY}',
    },
  })
  const resolved = resolveEntryVariables(entry, {
    dotenvDsh: { PROJECT_ENV: 'dsh-dotenv-wins' },
    dotenv: { PROJECT_ENV: 'dotenv', DOTENV_ONLY: 'only-in-root' },
    env: { PROCESS_ENV: 'process', CRED_ONLY: 'env-should-lose-to-dotenv-only? no: env wins over credentials' },
    credentials: { CRED_ONLY: 'cred-value' },
  })
  assert.deepEqual(resolved.args, ['dsh-dotenv-wins', 'only-in-root', 'process', 'env-should-lose-to-dotenv-only? no: env wins over credentials'])
  assert.deepEqual(resolved.env, {
    B: 'dsh-dotenv-wins',
    C: 'process',
    D: 'env-should-lose-to-dotenv-only? no: env wins over credentials',
  })
  assert.equal(resolved.diagnostics.length, 0)

  const credentialFallback = resolveEntryVariables(entry, {
    dotenvDsh: {},
    dotenv: {},
    env: {},
    credentials: { PROJECT_ENV: 'cred-project', DOTENV_ONLY: 'cred-dotenv', PROCESS_ENV: 'cred-process', CRED_ONLY: 'cred-value' },
  })
  assert.deepEqual(credentialFallback.args, ['cred-project', 'cred-dotenv', 'cred-process', 'cred-value'])
})

test('resolveEntryVariables: input values, missing variables, credential passthrough', () => {
  const entry = createEntry({
    name: 'x',
    source,
    requestedTransport: 'streamable-http',
    url: 'https://example/mcp',
    headers: {
      Authorization: 'Bearer ${input:apiKey}',
      'X-Num': '${input:num}',
      'X-Cred': '${credential:my-ref}',
    },
    expandTemplates: false,
  })
  const resolved = resolveEntryVariables(entry, {
    inputs: { apiKey: 'secret', num: 42 },
  })
  assert.deepEqual(resolved.headers, {
    Authorization: 'Bearer secret',
    'X-Num': '42',
    'X-Cred': '${credential:my-ref}',
  })
  assert.equal(resolved.expandTemplates, true)
  assert.equal(resolved.diagnostics.length, 0)

  const missing = resolveEntryVariables(createEntry({
    name: 'y',
    source,
    command: 'node',
    args: ['${input:missing}', '${NOPE}'],
    env: { X: '${ALSO_NOPE}' },
  }), { inputs: {} })
  assert.equal(missing.args[0], '${input:missing}')
  assert.equal(missing.args[1], '${NOPE}')
  assert.equal(missing.env.X, '${ALSO_NOPE}')
  const diagnostics = missing.diagnostics.filter((item) => item.code === 'missing-variable')
  assert.deepEqual(diagnostics.map((item) => item.field), ['args[0]', 'args[1]', 'env.X'])
  assert.ok(diagnostics.every((item) => item.severity === 'error'))
})

test('resolveEntryVariables: does not touch other fields', () => {
  const entry = createEntry({
    name: 'x',
    source,
    transport: 'stdio',
    command: 'node',
    oauth: { credentialKey: '${NOT_TOUCHED}' },
    reconnect: { enabled: false },
  })
  const resolved = resolveEntryVariables(entry, { env: { NOT_TOUCHED: 'should-not-appear' } })
  assert.deepEqual(resolved.oauth, { credentialKey: '${NOT_TOUCHED}' })
})
