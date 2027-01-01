/** Global MCP rows in the user-level `$DSH_HOME/cordis.patch.yml` and safe cleanup of the mist-sdk managed block. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'

export const CLIENT_PLUGIN = '@deepseek-ai/dsh-mcp-client'
export const MIST_BEGIN = '# >>> mist-sdk DSH MCP (managed) >>>'
export const MIST_END = '# <<< mist-sdk DSH MCP (managed) <<<'

const JS_TAG = { tag: 'tag:yaml.org,2002:js', resolve: (value) => ({ __jsExpr: String(value) }) }
const SUPPORTED_TRANSPORTS = new Set(['stdio', 'streamable-http'])

/** Path of the home-level user patch layer (`$DSH_HOME/cordis.patch.yml`). */
export function resolveRootPatchPath(options = {}) {
  if (typeof options.rootPatchPath === 'string' && options.rootPatchPath !== '') return options.rootPatchPath
  const dshHome = options.dshHome ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(dshHome, 'cordis.patch.yml')
}

function parseYaml(text) {
  return parse(text, { customTags: [JS_TAG] })
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasJsExpression(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  if (Object.hasOwn(value, '__jsExpr')) return true
  return Object.values(value).some((item) => hasJsExpression(item, seen))
}

function hasCredentialReference(value, seen = new WeakSet()) {
  if (typeof value === 'string') return value.includes('${credential:')
  if (value === null || typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  return Object.values(value).some((item) => hasCredentialReference(item, seen))
}

function unsupportedReasons(row) {
  const config = isPlainObject(row.config) ? row.config : {}
  const reasons = []
  if (hasJsExpression(row)) reasons.push('js-expression')
  if (config.oauth !== undefined) reasons.push('oauth')
  if (hasCredentialReference(row)) reasons.push('credentials')
  if (isPlainObject(config.env) && Object.keys(config.env).length > 0) reasons.push('env')
  if (isPlainObject(config.headers) && Object.keys(config.headers).length > 0) reasons.push('headers')
  if (typeof config.transport === 'string' && config.transport !== '' && !SUPPORTED_TRANSPORTS.has(config.transport)) reasons.push('transport')
  return reasons
}

/** Collect every `@deepseek-ai/dsh-mcp-client` row in a parsed patch document. */
function collectRows(value, out = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectRows(item, out)
    return out
  }
  if (!isPlainObject(value)) return out
  if (value.name === CLIENT_PLUGIN && isPlainObject(value.config)) {
    out.push(value)
    return out
  }
  for (const item of Object.values(value)) collectRows(item, out)
  return out
}

function findManagedBlock(lines) {
  const start = lines.findIndex((line) => line.trim() === MIST_BEGIN)
  if (start < 0) return null
  for (let index = start + 1; index < lines.length; index += 1) {
    if (lines[index].trim() === MIST_END) return { start, end: index }
  }
  return null
}

/**
 * Read global `dsh-mcp-client` rows from the home patch layer. Rows in the mist-sdk managed block are removable;
 * other rows are reported for display only. Values (env/headers) are never returned in the public view.
 */
export function readRootGlobalServers(options = {}) {
  const file = resolveRootPatchPath(options)
  const result = { file, exists: false, entries: [], diagnostics: [] }
  if (!existsSync(file)) return result
  result.exists = true
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    result.diagnostics.push({ severity: 'error', code: 'read-failed', message: error instanceof Error ? error.message : String(error) })
    return result
  }
  let doc
  try {
    doc = parseYaml(text)
  } catch (error) {
    result.diagnostics.push({ severity: 'error', code: 'parse-failed', message: error instanceof Error ? error.message : String(error) })
    return result
  }

  const lines = text.split(/\r?\n/)
  const block = findManagedBlock(lines)
  const managedIds = new Set()
  if (block !== null) {
    try {
      const parsed = parseYaml(lines.slice(block.start + 1, block.end).join('\n'))
      for (const row of collectRows(parsed)) if (typeof row.id === 'string' && row.id !== '') managedIds.add(row.id)
    } catch (error) {
      result.diagnostics.push({ severity: 'warning', code: 'managed-block-parse-failed', message: error instanceof Error ? error.message : String(error) })
    }
  }

  const seenIds = new Set()
  for (const row of collectRows(doc)) {
    const id = typeof row.id === 'string' ? row.id : ''
    if (id !== '') {
      if (seenIds.has(id)) continue
      seenIds.add(id)
    }
    const config = row.config
    const serverName = typeof config.serverName === 'string' && config.serverName.trim() !== '' ? config.serverName.trim() : id
    if (serverName === '') continue
    const managedByMistSdk = id !== '' && managedIds.has(id)
    result.entries.push({
      id,
      name: serverName,
      config,
      transport: typeof config.transport === 'string' ? config.transport : '',
      command: typeof config.command === 'string' ? config.command : '',
      url: typeof config.url === 'string' ? config.url : '',
      cwd: typeof config.cwd === 'string' ? config.cwd : '',
      managedByMistSdk,
      removable: managedByMistSdk,
      unsupported: unsupportedReasons(row),
    })
  }
  return result
}

function countInsertItems(value) {
  let count = 0
  const walk = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    if (!isPlainObject(node)) return
    if (Array.isArray(node.insert)) count += node.insert.length
    for (const [key, item] of Object.entries(node)) if (key !== 'insert') walk(item)
  }
  walk(value)
  return count
}

/**
 * Remove one row from the mist-sdk managed block by editing the original text (markers and comments stay intact).
 * Only rows inside that block can be removed; the result is re-parsed before the atomic write.
 */
export function removeRootGlobalServer(options = {}, id) {
  if (typeof id !== 'string' || id === '') throw Object.assign(new Error('id 必填'), { code: 'id-required' })
  const file = resolveRootPatchPath(options)
  if (!existsSync(file)) throw Object.assign(new Error('未找到全局补丁文件'), { code: 'global-patch-missing' })
  const text = readFileSync(file, 'utf8')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  const block = findManagedBlock(lines)
  if (block === null) throw Object.assign(new Error('未找到 mist-sdk 受管块'), { code: 'managed-block-missing' })

  const blockText = lines.slice(block.start + 1, block.end).join(eol)
  let parsedBlock
  try {
    parsedBlock = parseYaml(blockText)
  } catch (error) {
    throw Object.assign(new Error(`mist-sdk 受管块解析失败：${error instanceof Error ? error.message : String(error)}`), { code: 'managed-block-parse-failed' })
  }
  const managedRows = collectRows(parsedBlock)
  if (!managedRows.some((row) => row.id === id)) {
    throw Object.assign(new Error('该条目不在 mist-sdk 受管块中，未执行修改'), { code: 'not-managed' })
  }

  let start = -1
  for (let index = block.start + 1; index < block.end; index += 1) {
    const match = /^(\s*)-\s+id:\s*["']?([^"'\s#]+)["']?\s*(?:#.*)?$/.exec(lines[index])
    if (match !== null && match[2] === id) {
      start = index
      break
    }
  }
  if (start < 0) throw Object.assign(new Error('找不到要删除的 YAML 条目'), { code: 'row-not-found' })
  const indent = /^\s*/.exec(lines[start])[0].length
  let end = block.end
  for (let index = start + 1; index < block.end; index += 1) {
    const line = lines[index]
    const lineIndent = /^\s*/.exec(line)[0].length
    if (lineIndent <= indent && /^\s*-\s/.test(line)) {
      end = index
      break
    }
  }
  let removedLines = lines.slice(start, end)
  while (removedLines.length > 0 && removedLines[removedLines.length - 1].trim() === '') removedLines.pop()
  const next = [...lines.slice(0, start), ...lines.slice(end)]

  const afterBlock = findManagedBlock(next)
  if (afterBlock !== null) {
    const afterText = next.slice(afterBlock.start + 1, afterBlock.end).join(eol)
    let afterParsed
    try {
      afterParsed = parseYaml(afterText)
    } catch (error) {
      throw Object.assign(new Error(`删除后 mist-sdk 受管块解析失败：${error instanceof Error ? error.message : String(error)}`), { code: 'managed-block-parse-failed' })
    }
    if (countInsertItems(afterParsed) === 0) {
      for (let index = afterBlock.start + 1; index < afterBlock.end; index += 1) {
        if (/^\s*-\s+insert:\s*(?:#.*)?$/.test(next[index])) {
          next[index] = next[index].replace(/^(\s*-\s+insert:).*$/, '$1 []')
          break
        }
      }
    }
  }
  const output = next.join(eol)
  try {
    parseYaml(output)
  } catch (error) {
    throw Object.assign(new Error(`修改后的全局补丁不是合法 YAML，未写入：${error instanceof Error ? error.message : String(error)}`), { code: 'result-invalid' })
  }
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, output, 'utf8')
  renameSync(temp, file)
  return { removed: true, id, file }
}
