/** The plugin's own writable `.dsh/mcp.json` adapter. */
import { createEntry } from '../model.js'
import { collectUnmapped, parseJsonContainer } from './shared.js'

export const format = 'dsh'
export const file = '.dsh/mcp.json'

const CONTAINER = 'mcpServers'
const KNOWN = new Set([
  'transport', 'type', 'command', 'args', 'env', 'cwd', 'url', 'headers',
  'oauth', 'reconnect', 'toolLoading', 'catalogDescriptionMaxLength',
  'toolCallTimeoutMs', 'startupTimeoutMs', 'closeTimeoutMs',
  'expandTemplates', 'failOnStartupError', 'maxInstructionBytes',
  'enabled',
])

/**
 * @param {string} content
 * @param {{ file?: string }} [options]
 */
export function parseDsh(content, options = {}) {
  const sourceFile = options.file ?? file
  return parseJsonContainer(content, {
    file: sourceFile,
    containerKey: CONTAINER,
    mapEntry: (name, raw, source) => createEntry({
      name,
      source,
      requestedTransport: raw.transport !== undefined ? raw.transport : raw.type,
      command: raw.command,
      args: raw.args,
      env: raw.env,
      cwd: raw.cwd,
      url: raw.url,
      headers: raw.headers,
      enabled: raw.enabled,
      oauth: raw.oauth,
      reconnect: raw.reconnect,
      toolLoading: raw.toolLoading,
      catalogDescriptionMaxLength: raw.catalogDescriptionMaxLength,
      toolCallTimeoutMs: raw.toolCallTimeoutMs,
      startupTimeoutMs: raw.startupTimeoutMs,
      closeTimeoutMs: raw.closeTimeoutMs,
      expandTemplates: raw.expandTemplates,
      failOnStartupError: raw.failOnStartupError,
      maxInstructionBytes: raw.maxInstructionBytes,
      unmapped: collectUnmapped(raw, KNOWN),
    }),
  })
}
