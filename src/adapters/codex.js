/** Codex `.codex/config.toml` adapter (read-only), backed by smol-toml. */
import { parse as parseToml } from 'smol-toml'
import { createEntry, diagnostic, invalidEntry, isPlainObject } from '../model.js'
import { collectUnmapped } from './shared.js'

export const format = 'codex'
export const file = '.codex/config.toml'

const CONTAINER = 'mcp_servers'
const KNOWN = new Set([
  'command', 'args', 'env', 'env_vars', 'url', 'bearer_token_env_var', 'http_headers',
  'cwd', 'enabled', 'startup_timeout_sec', 'tool_timeout_sec',
])

function secondsToMs(seconds, field, diagnostics) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    diagnostics.push(diagnostic('error', 'invalid-field', `字段 "${field}" 必须是正数（秒）`, { field }))
    return undefined
  }
  return Math.round(seconds * 1000)
}

/**
 * @param {string} content
 * @param {{ file?: string }} [options]
 */
export function parseCodex(content, options = {}) {
  const sourceFile = options.file ?? file
  let root
  try {
    root = parseToml(content)
  } catch (error) {
    return {
      servers: [],
      diagnostics: [diagnostic('error', 'invalid-toml', `TOML 解析失败：${error instanceof Error ? error.message : String(error)}`)],
    }
  }
  if (!isPlainObject(root)) {
    return { servers: [], diagnostics: [diagnostic('error', 'invalid-root', '配置文件顶层必须是表')] }
  }
  const table = root[CONTAINER]
  if (table === undefined) return { servers: [], diagnostics: [] }
  if (!isPlainObject(table)) {
    return { servers: [], diagnostics: [diagnostic('error', 'invalid-servers', `"${CONTAINER}" 必须是表`)] }
  }

  const servers = []
  for (const [name, raw] of Object.entries(table)) {
    const source = { file: sourceFile, key: `${CONTAINER}.${name}` }
    if (!isPlainObject(raw)) {
      servers.push(invalidEntry(name, source, `服务器 "${name}" 的定义必须是表`))
      continue
    }
    const extra = []

    // env_vars forwards host variables: turn each name into a ${VAR} resolved by the variable pass.
    let env = raw.env
    if (raw.env_vars !== undefined) {
      if (!Array.isArray(raw.env_vars) || raw.env_vars.some((item) => typeof item !== 'string' || item.trim() === '')) {
        extra.push(diagnostic('error', 'invalid-field', '字段 "env_vars" 必须是环境变量名数组', { field: 'env_vars' }))
      } else if (raw.env === undefined) {
        env = {}
        for (const variable of raw.env_vars) env[variable] = `\${${variable}}`
      } else if (isPlainObject(raw.env)) {
        env = { ...raw.env }
        for (const variable of raw.env_vars) {
          if (!Object.hasOwn(env, variable)) env[variable] = `\${${variable}}`
        }
      }
    }

    let headers = raw.http_headers
    if (raw.http_headers !== undefined && !isPlainObject(raw.http_headers)) {
      extra.push(diagnostic('error', 'invalid-field', '字段 "http_headers" 必须是字符串键值对', { field: 'http_headers' }))
    }
    if (raw.bearer_token_env_var !== undefined) {
      if (typeof raw.bearer_token_env_var !== 'string' || raw.bearer_token_env_var.trim() === '') {
        extra.push(diagnostic('error', 'invalid-field', '字段 "bearer_token_env_var" 必须是环境变量名', { field: 'bearer_token_env_var' }))
      } else {
        const base = isPlainObject(raw.http_headers) ? { ...raw.http_headers } : {}
        for (const key of Object.keys(base)) {
          if (key.toLowerCase() === 'authorization') delete base[key]
        }
        base.Authorization = `Bearer \${${raw.bearer_token_env_var}}`
        headers = base
      }
    }

    let startupTimeoutMs
    let toolCallTimeoutMs
    if (raw.startup_timeout_sec !== undefined) {
      startupTimeoutMs = secondsToMs(raw.startup_timeout_sec, 'startup_timeout_sec', extra)
    }
    if (raw.tool_timeout_sec !== undefined) {
      toolCallTimeoutMs = secondsToMs(raw.tool_timeout_sec, 'tool_timeout_sec', extra)
    }

    servers.push(createEntry({
      name,
      source,
      command: raw.command,
      args: raw.args,
      env,
      cwd: raw.cwd,
      url: raw.url,
      headers,
      enabled: raw.enabled,
      startupTimeoutMs,
      toolCallTimeoutMs,
      diagnostics: extra,
      unmapped: collectUnmapped(raw, KNOWN),
    }))
  }
  return { servers, diagnostics: [] }
}
