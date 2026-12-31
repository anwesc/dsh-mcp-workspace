/** VS Code `.vscode/mcp.json` adapter (read-only). `envFile` is listed as unmapped. */
import { createEntry } from '../model.js'
import { collectUnmapped, parseJsonContainer } from './shared.js'

export const format = 'vscode'
export const file = '.vscode/mcp.json'

const CONTAINER = 'servers'
// envFile is a valid VS Code field that this plugin does not map, so leave it out of KNOWN.
const KNOWN = new Set(['type', 'command', 'args', 'env', 'url', 'headers'])

/**
 * @param {string} content
 * @param {{ file?: string }} [options]
 */
export function parseVscode(content, options = {}) {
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
      url: raw.url,
      headers: raw.headers,
      unmapped: collectUnmapped(raw, KNOWN),
    }),
  })
}
