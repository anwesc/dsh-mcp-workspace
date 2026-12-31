/** Workspace-level config assembly: five sources, merge, variable resolution. */
import { readFile as fsReadFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { diagnostic } from './model.js'
import { mergeSources } from './merge.js'
import { parseClaude } from './adapters/claude.js'
import { parseCursor } from './adapters/cursor.js'
import { parseVscode } from './adapters/vscode.js'
import { parseCodex } from './adapters/codex.js'
import { parseDsh } from './adapters/dsh-native.js'
import { parseCredentialsYaml, parseDotEnv, resolveAllVariables } from './variables.js'

/** Reads in priority order low → high. */
export const WORKSPACE_SOURCES = Object.freeze([
  { format: 'claude', file: '.mcp.json', parse: parseClaude },
  { format: 'cursor', file: '.cursor/mcp.json', parse: parseCursor },
  { format: 'vscode', file: '.vscode/mcp.json', parse: parseVscode },
  { format: 'codex', file: '.codex/config.toml', parse: parseCodex },
  { format: 'dsh', file: '.dsh/mcp.json', parse: parseDsh },
])

/** Project dotenv files, higher precedence first. */
export const DOTENV_FILES = Object.freeze({
  dsh: '.dsh/.env',
  project: '.env',
})

/**
 * Pure assembly over an already-read file map. Keys are workspace-relative file
 * names (the five config files plus `.dsh/.env` and `.env`); missing keys are
 * skipped.
 *
 * @param {Record<string, string | undefined>} files
 * @param {{
 *   env?: Record<string, string>,
 *   credentials?: Record<string, string>,
 *   inputs?: Record<string, unknown>,
 * }} [options]
 */
export function parseWorkspaceConfig(files, options = {}) {
  const fileMap = files ?? {}
  const sources = []
  for (const source of WORKSPACE_SOURCES) {
    const content = fileMap[source.file]
    if (typeof content !== 'string') continue
    const parsed = source.parse(content, { file: source.file })
    sources.push({
      format: source.format,
      file: source.file,
      servers: parsed.servers,
      diagnostics: parsed.diagnostics,
    })
  }
  const merged = mergeSources(sources)
  const variableContext = {
    dotenvDsh: parseDotEnv(fileMap[DOTENV_FILES.dsh]),
    dotenv: parseDotEnv(fileMap[DOTENV_FILES.project]),
    env: options.env ?? {},
    credentials: options.credentials ?? {},
    inputs: options.inputs ?? {},
  }
  return {
    servers: resolveAllVariables(merged.servers, variableContext),
    diagnostics: merged.diagnostics,
  }
}

/**
 * Read a workspace's config files from disk and run {@link parseWorkspaceConfig}.
 * File reads are injectable for tests; only ENOENT/ENOTDIR means "absent".
 *
 * @param {string} workspaceDir
 * @param {{
 *   readFile?: (path: string) => Promise<string>,
 *   env?: Record<string, string>,
 *   inputs?: Record<string, unknown>,
 *   credentials?: Record<string, string>,
 *   dshHome?: string,
 * }} [options]
 */
export async function loadWorkspaceConfig(workspaceDir, options = {}) {
  const readFile = options.readFile ?? ((path) => fsReadFile(path, 'utf8'))
  const env = options.env ?? process.env
  const dshHome = options.dshHome ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const files = {}
  const diagnostics = []
  const wanted = [
    ...WORKSPACE_SOURCES.map((source) => source.file),
    DOTENV_FILES.dsh,
    DOTENV_FILES.project,
  ]
  for (const file of wanted) {
    try {
      files[file] = await readFile(join(workspaceDir, file))
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') continue
      diagnostics.push(diagnostic('error', 'unreadable-file', `无法读取 ${file}：${error instanceof Error ? error.message : String(error)}`, { file }))
    }
  }

  let credentials = options.credentials
  if (credentials === undefined) {
    credentials = {}
    try {
      credentials = parseCredentialsYaml(await readFile(join(dshHome, '.credentials.yaml')))
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') {
        diagnostics.push(diagnostic('warning', 'credentials-unreadable', `无法读取凭据文件：${error instanceof Error ? error.message : String(error)}`))
      }
    }
  }

  const result = parseWorkspaceConfig(files, {
    env,
    inputs: options.inputs,
    credentials,
  })
  return {
    servers: result.servers,
    diagnostics: [...diagnostics, ...result.diagnostics],
  }
}
