/**
 * Merge parsed sources. Input order is low → high priority; a later source
 * replaces an earlier entry with the same server name (even when the later
 * entry is invalid, so a broken higher-priority definition never falls back
 * to running an older command).
 */

/**
 * @param {{
 *   format: string,
 *   file: string,
 *   servers: object[],
 *   diagnostics: object[],
 * }[]} sources
 */
export function mergeSources(sources) {
  const byName = new Map()
  const diagnostics = []
  for (const source of sources) {
    for (const item of source.diagnostics ?? []) {
      diagnostics.push({ file: source.file, ...item })
    }
    for (const server of source.servers ?? []) {
      byName.set(server.name, server)
    }
  }
  return { servers: [...byName.values()], diagnostics }
}
