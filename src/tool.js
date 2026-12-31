/** Read-only agent tool: workspace_mcp_status. */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { loadWorkspaceConfig } from './config.js'
import { workspaceServerViews } from './server.js'

function renderStatus(value) {
  const lines = ['workspace_mcp_status (read-only)']
  if (value.workspaceId !== undefined) {
    lines.push(`workspace: ${value.workspaceTitle ?? ''} (${value.workspaceRoot ?? ''})`)
  } else {
    lines.push('workspace: (none)')
  }
  if (value.servers.length === 0) lines.push('servers: (none)')
  for (const server of value.servers) {
    lines.push(`- ${server.name} [${server.status}] ${server.transport} approved=${server.approved} source=${server.sourceFile}`)
    for (const item of server.diagnostics) {
      lines.push(`    ${item.severity}: ${item.code}${item.field ? ` (${item.field})` : ''} — ${item.message}`)
    }
    if (server.unmapped.length > 0) lines.push(`    unmapped: ${server.unmapped.join(', ')}`)
  }
  return lines.join('\n')
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    workspaceId: { type: 'string' },
    workspaceTitle: { type: 'string' },
    workspaceRoot: { type: 'string' },
    servers: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', required: true },
          transport: { type: 'string', required: true },
          enabled: { type: 'boolean', required: true },
          sourceFile: { type: 'string', required: true },
          mountable: { type: 'boolean', required: true },
          approved: { type: 'boolean', required: true },
          status: { type: 'string', required: true },
          diagnostics: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                severity: { type: 'string', required: true },
                code: { type: 'string', required: true },
                message: { type: 'string', required: true },
                field: { type: 'string' },
              },
            },
          },
          unmapped: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
    },
  },
}

/**
 * @param {object} ctx Host plugin context providing `tools`
 * @param {{
 *   runtime: import('./runtime.js').WorkspaceMcpRuntime,
 *   trustStore: import('./trust.js').TrustStore,
 *   trustMode: 'prompt'|'auto',
 *   inputs?: Record<string, unknown>,
 * }} options
 */
export function registerWorkspaceMcpStatusTool(ctx, options) {
  const { runtime, trustStore, trustMode, inputs = {} } = options
  const tool = defineTool({
    name: 'workspace_mcp_status',
    description: 'Read-only status of the MCP servers declared for the calling agent\'s workspace: approval state, mount status, diagnostics, and unmapped fields. It cannot approve servers, change configuration, start processes, or probe connections.',
    parameters: {},
    output: {
      schema: OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderStatus(value) }],
    },
    async execute(_args, exec) {
      const agent = exec.agent
      if (agent === undefined) throw new Error('workspace_mcp_status requires an agent Session')
      const workspace = runtime.resolveWorkspace(agent)
      if (workspace === undefined) return { servers: [] }
      const registry = ctx.get('workspaceRegistry')
      const rootDir = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
      const config = await loadWorkspaceConfig(rootDir, { inputs })
      const snapshot = runtime.snapshot()
      const views = workspaceServerViews({
        runtime,
        trustStore,
        trustMode,
        workspaceId: workspace.id,
        config,
        snapshot,
      })
      return {
        workspaceId: workspace.id,
        workspaceTitle: workspace.title,
        workspaceRoot: rootDir,
        servers: views.map((server) => ({
          name: server.name,
          transport: server.transport ?? '',
          enabled: server.enabled,
          sourceFile: server.source?.file ?? '',
          mountable: server.mountable,
          approved: server.approved,
          status: server.status,
          diagnostics: (server.diagnostics ?? []).map((item) => ({
            severity: item.severity,
            code: item.code,
            message: item.message,
            ...(item.field === undefined ? {} : { field: item.field }),
          })),
          unmapped: (server.unmapped ?? []).map((item) => item.field),
        })),
      }
    },
  })
  return ctx.tools.register(tool)
}
