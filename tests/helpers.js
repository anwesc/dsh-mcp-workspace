import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'workspace')

export const FIXTURE_FILES = [
  '.mcp.json',
  '.cursor/mcp.json',
  '.vscode/mcp.json',
  '.codex/config.toml',
  '.dsh/mcp.json',
  '.dsh/.env',
  '.env',
]

export async function readFixtureMap() {
  const files = {}
  for (const name of FIXTURE_FILES) files[name] = await readFile(join(fixturesDir, name), 'utf8')
  return files
}

export async function readFixture(name) {
  return readFile(join(fixturesDir, name), 'utf8')
}

export function byName(result, name) {
  return result.servers.find((server) => server.name === name)
}

export function codes(entry) {
  return entry.diagnostics.map((item) => item.code)
}

export const FIXTURE_ENV = {
  PROCESS_ENV: 'process-env-value',
  PROJECT_ENV: 'process-env-loses',
  CODEX_FORWARDED: 'codex-forward-value',
  CODEX_TOKEN: 'codex-secret',
}

export const FIXTURE_CREDENTIALS = {
  CRED_ONLY: 'cred-value',
}

export const FIXTURE_INPUTS = {
  apiKey: 'input-secret',
}
