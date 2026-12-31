// Host entry: per-agent workspace MCP mounting (M2) + trust gate and HTTP API (M3).
import { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { WorkspaceMcpRuntime } from './src/runtime.js'
import { TrustStore } from './src/trust.js'
import { API_PATH, createWorkspaceMcpApi } from './src/server.js'

export const name = 'dsh-workspace-mcp'
export const inject = ['workspaceRegistry', 'agents', 'webServer']

export function apply(ctx, config = {}) {
  const trustMode = config.trust?.mode === 'auto' ? 'auto' : 'prompt'
  const trustStore = new TrustStore({ dshHome: config.dshHome, stateDir: config.stateDir })
  const runtime = new WorkspaceMcpRuntime(ctx, {
    ...config,
    McpClientHost,
    isApproved: (workspaceId, entry) => trustMode === 'auto' || trustStore.isApproved(workspaceId, entry),
  })
  ctx.provide('workspaceMcp', runtime)
  const api = createWorkspaceMcpApi({
    ctx,
    runtime,
    trustStore,
    trustMode,
    inputs: config.inputs ?? {},
  })
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: API_PATH, handler: api }), 'workspace-mcp: api')
  ctx.effect(() => () => runtime.dispose(), 'workspace-mcp.runtime')
  runtime.start()
}
