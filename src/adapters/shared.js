/** Shared helpers for the JSON/TOML format adapters. */
import { diagnostic, invalidEntry, isPlainObject } from '../model.js'

export { isPlainObject }

/** Parse JSON, returning either a value or a source-level diagnostic. */
export function parseJsonText(content) {
  try {
    return { value: JSON.parse(content) }
  } catch (error) {
    return { error: diagnostic('error', 'invalid-json', `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`) }
  }
}

/** Fields present in the raw entry that the adapter does not map. */
export function collectUnmapped(raw, knownFields) {
  const unmapped = []
  for (const key of Object.keys(raw)) {
    if (!knownFields.has(key)) unmapped.push({ field: key, value: raw[key] })
  }
  return unmapped
}

/**
 * Parse a JSON config whose servers live in one object container (`mcpServers` / `servers`).
 * Missing container means an empty config; wrong-typed container is a source error.
 */
export function parseJsonContainer(content, { file, containerKey, mapEntry }) {
  const parsed = parseJsonText(content)
  if (parsed.error) return { servers: [], diagnostics: [parsed.error] }
  const root = parsed.value
  if (!isPlainObject(root)) {
    return { servers: [], diagnostics: [diagnostic('error', 'invalid-root', '配置文件顶层必须是对象')] }
  }
  const container = root[containerKey]
  if (container === undefined) return { servers: [], diagnostics: [] }
  if (!isPlainObject(container)) {
    return { servers: [], diagnostics: [diagnostic('error', 'invalid-servers', `"${containerKey}" 必须是对象`)] }
  }
  const servers = []
  for (const [name, raw] of Object.entries(container)) {
    const source = { file, key: `${containerKey}.${name}` }
    if (!isPlainObject(raw)) {
      servers.push(invalidEntry(name, source, `服务器 "${name}" 的定义必须是对象`))
      continue
    }
    servers.push(mapEntry(name, raw, source))
  }
  return { servers, diagnostics: [] }
}
