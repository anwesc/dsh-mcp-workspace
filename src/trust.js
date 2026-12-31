/** Trust store: per-workspace server approvals bound to a definition fingerprint. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { toMcpClientConfig } from './model.js'

/** SHA-256 of the mount-relevant canonical configuration (server name included). */
export function fingerprintEntry(entry) {
  const canonical = JSON.stringify(toMcpClientConfig(entry))
  return createHash('sha256').update(canonical).digest('hex')
}

/** File-backed approval records under `$DSH_HOME/dsh-mcp-workspace/approvals.json`. */
export class TrustStore {
  constructor(options = {}) {
    const dshHome = options.dshHome ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
    this.dir = options.stateDir ?? join(dshHome, 'dsh-mcp-workspace')
    this.file = options.file ?? join(this.dir, 'approvals.json')
    this.data = { version: 1, approvals: {} }
    this.load()
  }

  load() {
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8'))
      if (raw !== null && typeof raw === 'object' && raw.approvals !== null && typeof raw.approvals === 'object' && !Array.isArray(raw.approvals)) {
        this.data = { version: 1, approvals: raw.approvals }
        return
      }
    } catch { /* absent or unreadable: start empty */ }
    this.data = { version: 1, approvals: {} }
  }

  save() {
    mkdirSync(this.dir, { recursive: true })
    const temp = `${this.file}.${process.pid}.tmp`
    writeFileSync(temp, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8')
    renameSync(temp, this.file)
  }

  /** The stored approval record for one server, if any. */
  get(workspaceId, name) {
    return this.data.approvals[workspaceId]?.[name]
  }

  /** Approval counts only while the stored fingerprint matches the current definition. */
  isApproved(workspaceId, entry) {
    const record = this.get(workspaceId, entry.name)
    return record !== undefined && record.fingerprint === fingerprintEntry(entry)
  }

  approve(workspaceId, entry) {
    const fingerprint = fingerprintEntry(entry)
    const workspace = this.data.approvals[workspaceId] ?? (this.data.approvals[workspaceId] = {})
    workspace[entry.name] = { fingerprint, approvedAt: new Date().toISOString() }
    this.save()
    return workspace[entry.name]
  }

  revoke(workspaceId, name) {
    const workspace = this.data.approvals[workspaceId]
    if (workspace === undefined || !(name in workspace)) return false
    delete workspace[name]
    if (Object.keys(workspace).length === 0) delete this.data.approvals[workspaceId]
    this.save()
    return true
  }

  list(workspaceId) {
    return { ...(this.data.approvals[workspaceId] ?? {}) }
  }
}
