// Host entry: per-agent workspace MCP mounting (M2) + trust gate/API/UI backend (M3) + M4 tools.
import { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { WorkspaceMcpRuntime } from './src/runtime.js'
import { TrustStore } from './src/trust.js'
import { API_PATH, createWorkspaceMcpApi } from './src/server.js'
import { registerWorkspaceMcpStatusTool } from './src/tool.js'

export const name = 'dsh-workspace-mcp'
export const inject = ['workspaceRegistry', 'agents', 'webServer', 'tools']

export function apply(ctx, config = {}) {
  const trustMode = config.trust?.mode === 'auto' ? 'auto' : 'prompt'
  const inputs = config.inputs ?? {}
  const trustStore = new TrustStore({ dshHome: config.dshHome, stateDir: config.stateDir })
  const runtime = new WorkspaceMcpRuntime(ctx, {
    ...config,
    McpClientHost,
    isApproved: (workspaceId, entry) => trustMode === 'auto' || trustStore.isApproved(workspaceId, entry),
  })
  ctx.provide('workspaceMcp', runtime)

  // One isolated host for validate/probe/authorization; mounting itself happens per agent in runtime.js.
  const probeHost = new McpClientHost(ctx.isolate('mcpClientHost'))
  const api = createWorkspaceMcpApi({
    ctx,
    runtime,
    trustStore,
    trustMode,
    inputs,
    host: probeHost,
  })
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: API_PATH, handler: api }), 'workspace-mcp: api')
  ctx.effect(() => registerWorkspaceMcpStatusTool(ctx, { runtime, trustStore, trustMode, inputs }), 'workspace-mcp: status tool')
  ctx.effect(() => () => runtime.dispose(), 'workspace-mcp.runtime')
  runtime.start()
}
