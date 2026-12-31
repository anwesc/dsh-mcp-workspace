/** Variable resolution: `${VAR}`, `${input:NAME}`, `${credential:REF}`. */
import { parse as parseYaml } from 'yaml'
import { diagnostic, isPlainObject } from './model.js'

const TOKEN_RE = /\$\{([^}]+)\}/g
const CREDENTIAL_PREFIX = 'credential:'
const INPUT_PREFIX = 'input:'

/**
 * Parse a dotenv text into a plain name→value map. Supports comments, optional
 * `export ` prefix, single/double quotes, and basic escapes in double quotes.
 */
export function parseDotEnv(text) {
  const output = {}
  if (typeof text !== 'string' || text.length === 0) return output
  for (const rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    if (line.startsWith('export ')) line = line.slice(7).trim()
    const equals = line.indexOf('=')
    if (equals <= 0) continue
    const key = line.slice(0, equals).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    let value = line.slice(equals + 1).trim()
    const quote = value[0]
    if (quote === '"' || quote === "'") {
      let end = -1
      if (quote === '"') {
        for (let index = 1; index < value.length; index++) {
          if (value[index] === '\\') { index++; continue }
          if (value[index] === '"') { end = index; break }
        }
      } else {
        end = value.indexOf("'", 1)
      }
      if (end > 0) {
        const inner = value.slice(1, end)
        value = quote === '"'
          ? inner
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\t/g, '\t')
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, '\\')
          : inner
      } else {
        const comment = value.indexOf(' #')
        if (comment >= 0) value = value.slice(0, comment).trim()
      }
    } else {
      const comment = value.indexOf(' #')
      if (comment >= 0) value = value.slice(0, comment).trim()
    }
    output[key] = value
  }
  return output
}

/**
 * Read the `refs` map from a DSH credentials document (`$DSH_HOME/.credentials.yaml`).
 * A legacy pre-release flat mapping without `version`/`refs` is accepted too.
 * Returns an empty map for absent/invalid/unreadable documents; unresolved
 * variables then surface as missing-variable diagnostics.
 */
export function parseCredentialsYaml(text) {
  if (typeof text !== 'string' || text.trim() === '') return {}
  let root
  try {
    root = parseYaml(text)
  } catch {
    return {}
  }
  if (!isPlainObject(root)) return {}
  let refs
  if (isPlainObject(root.refs)) refs = root.refs
  else if (!('version' in root) && !('records' in root)) refs = root
  else refs = {}
  const output = {}
  for (const [key, value] of Object.entries(refs)) {
    if (typeof value === 'string') output[key] = value
  }
  return output
}

function inputToString(value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
}

function lookupVariable(name, context) {
  // Order per PLAN: project .dsh/.env → project .env → host process env → credentials file.
  for (const source of [context.dotenvDsh, context.dotenv, context.env, context.credentials]) {
    if (isPlainObject(source) && Object.hasOwn(source, name) && typeof source[name] === 'string') {
      return source[name]
    }
  }
  return undefined
}

function resolveTemplate(text, context, fieldPath, diagnostics, state) {
  return text.replace(TOKEN_RE, (match, token) => {
    if (token.startsWith(CREDENTIAL_PREFIX)) {
      state.usedCredential = true
      return match
    }
    if (token.startsWith(INPUT_PREFIX)) {
      const name = token.slice(INPUT_PREFIX.length)
      const inputs = context.inputs
      if (name !== '' && isPlainObject(inputs) && Object.hasOwn(inputs, name)) {
        const value = inputToString(inputs[name])
        if (value !== undefined) return value
      }
      diagnostics.push(diagnostic('error', 'missing-variable', `变量 ${match} 没有值`, { field: fieldPath }))
      return match
    }
    const value = lookupVariable(token, context)
    if (value === undefined) {
      diagnostics.push(diagnostic('error', 'missing-variable', `变量 ${match} 未解析`, { field: fieldPath }))
      return match
    }
    return value
  })
}

/**
 * Resolve variables in the fields named by PLAN: command/args/env/cwd/url/headers.
 * Missing variables add error diagnostics (entry becomes unmountable) and keep
 * the original token visible. `${credential:REF}` is kept verbatim and turns on
 * `expandTemplates`.
 *
 * @param {object} entry normalized server entry
 * @param {{ env?: object, dotenv?: object, dotenvDsh?: object, credentials?: object, inputs?: object }} [context]
 */
export function resolveEntryVariables(entry, context = {}) {
  const safeContext = {
    env: context.env ?? {},
    dotenv: context.dotenv ?? {},
    dotenvDsh: context.dotenvDsh ?? {},
    credentials: context.credentials ?? {},
    inputs: context.inputs ?? {},
  }
  const diagnostics = [...(entry.diagnostics ?? [])]
  const state = { usedCredential: false }
  const resolve = (value, fieldPath) => typeof value === 'string'
    ? resolveTemplate(value, safeContext, fieldPath, diagnostics, state)
    : value

  const next = { ...entry, diagnostics }
  if (typeof entry.command === 'string') next.command = resolve(entry.command, 'command')
  if (typeof entry.cwd === 'string') next.cwd = resolve(entry.cwd, 'cwd')
  if (typeof entry.url === 'string') next.url = resolve(entry.url, 'url')
  if (Array.isArray(entry.args)) next.args = entry.args.map((arg, index) => resolve(arg, `args[${index}]`))
  if (isPlainObject(entry.env)) {
    next.env = {}
    for (const [key, value] of Object.entries(entry.env)) next.env[key] = resolve(value, `env.${key}`)
  }
  if (isPlainObject(entry.headers)) {
    next.headers = {}
    for (const [key, value] of Object.entries(entry.headers)) next.headers[key] = resolve(value, `headers.${key}`)
  }
  if (state.usedCredential) next.expandTemplates = true
  return next
}

/** Resolve variables for every server. */
export function resolveAllVariables(servers, context = {}) {
  return (servers ?? []).map((entry) => resolveEntryVariables(entry, context))
}
