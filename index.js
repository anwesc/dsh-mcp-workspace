// Host entry: per-agent workspace MCP mounting (M2).
import { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { WorkspaceMcpRuntime } from './src/runtime.js'

export const name = 'dsh-workspace-mcp'
export const inject = ['workspaceRegistry', 'agents']

export function apply(ctx, config = {}) {
  const runtime = new WorkspaceMcpRuntime(ctx, { ...config, McpClientHost })
  ctx.provide('workspaceMcp', runtime)
  ctx.effect(() => () => runtime.dispose(), 'workspace-mcp.runtime')
  runtime.start()
}
