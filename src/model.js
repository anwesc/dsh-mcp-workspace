/**
 * Shared internal model for workspace MCP servers and the field validation that
 * every format adapter funnels through.
 */

/** Valid server names: stable model-facing namespace for `mcp__<name>__<tool>`. */
export const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

/** Transports the host mcp-client supports. */
export const SUPPORTED_TRANSPORTS = Object.freeze(['stdio', 'streamable-http'])

/**
 * @param {'error'|'warning'} severity
 * @param {string} code
 * @param {string} message
 * @param {Record<string, unknown>} [extra]
 */
export function diagnostic(severity, code, message, extra = {}) {
  return { severity, code, message, ...extra }
}

/** @param {unknown} value */
export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fieldError(diagnostics, field, message, code = 'invalid-field') {
  diagnostics.push(diagnostic('error', code, message, { field }))
}

function fieldWarning(diagnostics, field, code, message) {
  diagnostics.push(diagnostic('warning', code, message, { field }))
}

function normalizeRequestedTransport(raw, diagnostics) {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'string') {
    fieldError(diagnostics, 'transport', '传输字段必须是字符串')
    return {}
  }
  const value = raw.trim().toLowerCase()
  if (value === '') return {}
  if (value === 'stdio') return { normalized: 'stdio' }
  if (value === 'http' || value === 'streamable-http' || value === 'streamablehttp' || value === 'streamable_http') {
    return { normalized: 'streamable-http' }
  }
  diagnostics.push(diagnostic('error', 'unsupported-transport', `不支持的传输方式 "${raw}"（只支持 stdio 与 streamable-http）`, { field: 'transport' }))
  return { unsupported: true, raw: value }
}

function readString(target, field, value, diagnostics, { required = false } = {}) {
  if (value === undefined) {
    if (required) fieldError(diagnostics, field, `缺少必需字段 "${field}"`, 'missing-field')
    return
  }
  if (typeof value !== 'string') {
    fieldError(diagnostics, field, `字段 "${field}" 必须是字符串`)
    return
  }
  target[field] = value
}

function readStringArray(field, value, diagnostics) {
  if (!Array.isArray(value)) {
    fieldError(diagnostics, field, `字段 "${field}" 必须是字符串数组`)
    return undefined
  }
  const output = []
  value.forEach((item, index) => {
    if (typeof item === 'string') output.push(item)
    else fieldError(diagnostics, `${field}[${index}]`, `字段 "${field}[${index}]" 必须是字符串`)
  })
  return output
}

function readStringMap(field, value, diagnostics) {
  if (!isPlainObject(value)) {
    fieldError(diagnostics, field, `字段 "${field}" 必须是字符串键值对`)
    return undefined
  }
  const output = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') output[key] = item
    else fieldError(diagnostics, `${field}.${key}`, `字段 "${field}.${key}" 必须是字符串`)
  }
  return output
}

function readPositiveNumber(target, field, value, diagnostics) {
  if (value === undefined) return
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fieldError(diagnostics, field, `字段 "${field}" 必须是正数`)
    return
  }
  target[field] = value
}

function readBoolean(target, field, value, diagnostics) {
  if (value === undefined) return
  if (typeof value !== 'boolean') {
    fieldError(diagnostics, field, `字段 "${field}" 必须是布尔值`)
    return
  }
  target[field] = value
}

function readPlainObject(target, field, value, diagnostics) {
  if (value === undefined) return
  if (!isPlainObject(value)) {
    fieldError(diagnostics, field, `字段 "${field}" 必须是对象`)
    return
  }
  target[field] = { ...value }
}

/**
 * Build one normalized server entry. Accepts already-mapped fields from any
 * adapter; validates names, transport, field types, and records diagnostics.
 *
 * @param {{
 *   name: string,
 *   source: { file: string, key: string },
 *   requestedTransport?: unknown,
 *   command?: unknown, args?: unknown, env?: unknown, cwd?: unknown,
 *   url?: unknown, headers?: unknown,
 *   enabled?: unknown,
 *   oauth?: unknown, reconnect?: unknown, toolLoading?: unknown,
 *   catalogDescriptionMaxLength?: unknown,
 *   toolCallTimeoutMs?: unknown, startupTimeoutMs?: unknown, closeTimeoutMs?: unknown,
 *   expandTemplates?: unknown, failOnStartupError?: unknown, maxInstructionBytes?: unknown,
 *   unmapped?: { field: string, value?: unknown }[],
 *   diagnostics?: object[],
 * }} input
 */
export function createEntry(input) {
  const {
    name, source, requestedTransport,
    command, args, env, cwd, url, headers,
    enabled = true,
    oauth, reconnect, toolLoading, catalogDescriptionMaxLength,
    toolCallTimeoutMs, startupTimeoutMs, closeTimeoutMs,
    expandTemplates, failOnStartupError, maxInstructionBytes,
    unmapped = [], diagnostics: inputDiagnostics = [],
  } = input
  const diagnostics = [...inputDiagnostics]
  const entry = {
    name,
    transport: undefined,
    enabled: true,
    source,
    diagnostics,
    unmapped: Array.isArray(unmapped) ? unmapped.map((item) => ({ ...item })) : [],
  }

  if (typeof name !== 'string' || !SERVER_NAME_PATTERN.test(name)) {
    fieldError(diagnostics, 'name', `服务器名 ${JSON.stringify(name)} 不符合 ${SERVER_NAME_PATTERN}`, 'invalid-name')
  }

  if (typeof enabled !== 'boolean') fieldError(diagnostics, 'enabled', '字段 "enabled" 必须是布尔值')
  else entry.enabled = enabled

  const hint = normalizeRequestedTransport(requestedTransport, diagnostics)
  let transport = hint.normalized
  if (hint.unsupported) {
    entry.transport = hint.raw
  } else if (transport === undefined) {
    if (url !== undefined) transport = 'streamable-http'
    else if (command !== undefined) transport = 'stdio'
    else fieldError(diagnostics, 'transport', '无法判断传输方式：既没有 url 也没有 command', 'missing-transport')
  }
  if (transport !== undefined) entry.transport = transport

  readString(entry, 'command', command, diagnostics)
  readString(entry, 'cwd', cwd, diagnostics)
  readString(entry, 'url', url, diagnostics)
  if (args !== undefined) {
    const parsed = readStringArray('args', args, diagnostics)
    if (parsed !== undefined) entry.args = parsed
  }
  if (env !== undefined) {
    const parsed = readStringMap('env', env, diagnostics)
    if (parsed !== undefined) entry.env = parsed
  }
  if (headers !== undefined) {
    const parsed = readStringMap('headers', headers, diagnostics)
    if (parsed !== undefined) entry.headers = parsed
  }

  if (entry.transport === 'stdio' && (typeof entry.command !== 'string' || entry.command.trim() === '')) {
    fieldError(diagnostics, 'command', 'stdio 服务器需要非空的 command', 'missing-command')
  }
  if (entry.transport === 'streamable-http' && (typeof entry.url !== 'string' || entry.url.trim() === '')) {
    fieldError(diagnostics, 'url', 'streamable-http 服务器需要非空的 url', 'missing-url')
  }

  readPositiveNumber(entry, 'toolCallTimeoutMs', toolCallTimeoutMs, diagnostics)
  readPositiveNumber(entry, 'startupTimeoutMs', startupTimeoutMs, diagnostics)
  readPositiveNumber(entry, 'closeTimeoutMs', closeTimeoutMs, diagnostics)
  if (catalogDescriptionMaxLength !== undefined) {
    if (typeof catalogDescriptionMaxLength !== 'number' || !Number.isInteger(catalogDescriptionMaxLength) || catalogDescriptionMaxLength < 4) {
      fieldError(diagnostics, 'catalogDescriptionMaxLength', '字段 "catalogDescriptionMaxLength" 必须是不小于 4 的整数')
    } else entry.catalogDescriptionMaxLength = catalogDescriptionMaxLength
  }
  if (maxInstructionBytes !== undefined) {
    if (typeof maxInstructionBytes !== 'number' || !Number.isInteger(maxInstructionBytes) || maxInstructionBytes < 1) {
      fieldError(diagnostics, 'maxInstructionBytes', '字段 "maxInstructionBytes" 必须是正整数')
    } else entry.maxInstructionBytes = maxInstructionBytes
  }
  readBoolean(entry, 'expandTemplates', expandTemplates, diagnostics)
  readBoolean(entry, 'failOnStartupError', failOnStartupError, diagnostics)
  readPlainObject(entry, 'oauth', oauth, diagnostics)
  readPlainObject(entry, 'reconnect', reconnect, diagnostics)
  if (toolLoading !== undefined) {
    if (toolLoading !== 'eager' && toolLoading !== 'on-demand') {
      fieldError(diagnostics, 'toolLoading', '字段 "toolLoading" 只能是 "eager" 或 "on-demand"')
    } else entry.toolLoading = toolLoading
  }

  if (entry.transport === 'stdio') {
    if (url !== undefined) fieldWarning(diagnostics, 'url', 'unused-field', 'stdio 服务器不使用字段 "url"')
    if (headers !== undefined) fieldWarning(diagnostics, 'headers', 'unused-field', 'stdio 服务器不使用字段 "headers"')
    if (oauth !== undefined) fieldWarning(diagnostics, 'oauth', 'unused-field', 'stdio 服务器不支持字段 "oauth"')
  } else if (entry.transport === 'streamable-http') {
    for (const [field, value] of [['command', command], ['args', args], ['env', env], ['cwd', cwd]]) {
      if (value !== undefined) fieldWarning(diagnostics, field, 'unused-field', `streamable-http 服务器不使用字段 "${field}"`)
    }
  }

  for (const item of entry.unmapped) {
    diagnostics.push(diagnostic('warning', 'unmapped-field', `字段 "${item.field}" 未映射`, { field: item.field }))
  }

  return entry
}

/** An entry whose raw definition could not even be read as an object. */
export function invalidEntry(name, source, message, code = 'invalid-entry') {
  return {
    name,
    transport: undefined,
    enabled: true,
    source,
    diagnostics: [diagnostic('error', code, message)],
    unmapped: [],
  }
}

/** Whether this entry currently has any error-level diagnostic. */
export function hasErrors(entry) {
  return entry.diagnostics.some((item) => item.severity === 'error')
}

/** Whether the entry is enabled, valid, and uses a supported transport. */
export function isMountable(entry) {
  return entry.enabled !== false
    && !hasErrors(entry)
    && SUPPORTED_TRANSPORTS.includes(entry.transport)
}

/** The DSH mcp-client fields for a mountable entry (M2 uses this). */
export function toMcpClientConfig(entry) {
  const config = {
    transport: entry.transport,
    serverName: entry.name,
  }
  if (entry.transport === 'stdio') {
    config.command = entry.command
    if (entry.args !== undefined) config.args = [...entry.args]
    if (entry.env !== undefined) config.env = { ...entry.env }
    if (entry.cwd !== undefined) config.cwd = entry.cwd
  } else {
    config.url = entry.url
    if (entry.headers !== undefined) config.headers = { ...entry.headers }
  }
  for (const field of [
    'reconnect', 'toolLoading', 'catalogDescriptionMaxLength',
    'toolCallTimeoutMs', 'startupTimeoutMs', 'closeTimeoutMs',
    'expandTemplates', 'failOnStartupError', 'maxInstructionBytes',
  ]) {
    if (entry[field] !== undefined) config[field] = entry[field]
  }
  if (entry.transport === 'streamable-http' && entry.oauth !== undefined) config.oauth = entry.oauth
  return config
}
