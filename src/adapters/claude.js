/** Claude Code `.mcp.json` adapter (read-only). */
import { createEntry } from '../model.js'
import { collectUnmapped, parseJsonContainer } from './shared.js'

export const format = 'claude'
export const file = '.mcp.json'

const CONTAINER = 'mcpServers'
const KNOWN = new Set(['type', 'command', 'args', 'env', 'cwd', 'url', 'headers'])

/**
 * @param {string} content
 * @param {{ file?: string }} [options]
 */
export function parseClaude(content, options = {}) {
  const sourceFile = options.file ?? file
  return parseJsonContainer(content, {
    file: sourceFile,
    containerKey: CONTAINER,
    mapEntry: (name, raw, source) => createEntry({
      name,
      source,
      requestedTransport: raw.type,
      command: raw.command,
      args: raw.args,
      env: raw.env,
      cwd: raw.cwd,
      url: raw.url,
      headers: raw.headers,
      unmapped: collectUnmapped(raw, KNOWN),
    }),
  })
}
