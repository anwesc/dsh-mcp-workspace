// Host entry: per-agent workspace MCP mounting (M2) + trust gate/API/UI backend (M3) + M4 tools.
import { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { WorkspaceMcpRuntime } from './src/runtime.js'
import { TrustStore } from './src/trust.js'
import { API_PATH, createWorkspaceMcpApi } from './src/server.js'
import { registerWorkspaceMcpStatusTool } from './src/tool.js'

export const name = 'dsh-mcp-workspace'
export const inject = ['workspaceRegistry', 'agents', 'webServer', 'tools']

export function apply(ctx, config = {}) {
  // 默认批准（auto）；显式配置 trust.mode: 'prompt' 才改回人工批准。
  const trustMode = config.trust?.mode === 'prompt' ? 'prompt' : 'auto'
  const inputs = config.inputs ?? {}
  const trustStore = new TrustStore({ dshHome: config.dshHome, stateDir: config.stateDir })
  const isDisabled = (workspaceId, entry) => trustStore.isDisabled(workspaceId, entry.name)
  const runtime = new WorkspaceMcpRuntime(ctx, {
    ...config,
    McpClientHost,
    isDisabled,
    isApproved: (workspaceId, entry) => !isDisabled(workspaceId, entry)
      && (trustMode === 'auto' || trustStore.isApproved(workspaceId, entry)),
  })
  ctx.provide('workspaceMcp', runtime)

  const api = createWorkspaceMcpApi({
    ctx,
    runtime,
    trustStore,
    trustMode,
    inputs,
    dshHome: config.dshHome,
    rootPatchPath: config.rootPatchPath,
  })
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: API_PATH, handler: api }), 'workspace-mcp: api')
  ctx.effect(() => registerWorkspaceMcpStatusTool(ctx, { runtime, trustStore, trustMode, inputs }), 'workspace-mcp: status tool')
  ctx.effect(() => () => runtime.dispose(), 'workspace-mcp.runtime')
  runtime.start()
}
