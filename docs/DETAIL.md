# MCP Workspace

Manage MCP servers per workspace in DeepSeek Harness: a workspace's declarations apply only to sessions and subagents in that workspace, and common MCP configs from Claude Code, Cursor, VS Code, Codex and GitHub Copilot are read in place.

## Where to find it

- **MCP button in the session header**: shows running (green) / error (red) / disabled (gray) counts for the current workspace, non-zero counts only; click to open the MCP management popover for that session, with disable/enable, test connection, retry, details and a link to all workspaces.
- **MCP management in the left sidebar** (below Plugins, order 0.8):
  - **Workspaces** tab: a search box filters by name, directory or full path as you type; the right side shows the workspace's server status, diagnostics and config, and `.dsh/mcp.json` is editable (with format notes, example and a "fill example" button).
  - **Global MCP** tab: lists global `@deepseek-ai/dsh-mcp-client` rows from `~/.dsh/cordis.patch.yml`, 8 per page with previous/next.

## Config sources

| Workspace file | Read by | This plugin |
|---|---|---|
| `.dsh/mcp.json` | DSH (this plugin) | read/write |
| `.mcp.json` | Claude Code, GitHub Copilot | read-only |
| `.cursor/mcp.json` | Cursor | read-only |
| `.vscode/mcp.json` | VS Code legacy Local harness | read-only |
| `.codex/config.toml` | Codex | read-only |

Same-name precedence (low → high): `.mcp.json` < `.cursor/mcp.json` < `.vscode/mcp.json` < `.codex/config.toml` < `.dsh/mcp.json`.

Writable `.dsh/mcp.json` example:

```json
{
  "mcpServers": {
    "demo": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "some-mcp-server"],
      "env": { "API_KEY": "${API_KEY}" }
    }
  }
}
```

`${VAR}` resolves as project `.dsh/.env` → project `.env` → process environment → `$DSH_HOME/.credentials.yaml`; `${input:NAME}` reads `inputs` from plugin config; `${credential:REF}` is passed through to the host mcp-client unchanged.

## Default behavior

- Servers are approved and mounted automatically, and each can be disabled/enabled from the UI. For manual approval set `trust.mode: prompt` in plugin config; approval is bound to a config fingerprint.
- Disabling a `.dsh/mcp.json` entry writes back its `enabled` field; disable overrides for read-only sources are stored in `$DSH_HOME/dsh-mcp-workspace/disabled.json`.
- Approval records live in `$DSH_HOME/dsh-mcp-workspace/approvals.json`.
- `stdio` and `streamable-http` are supported; SSE / WebSocket rows report an error and are not mounted.
- The only model-facing tool is the read-only `workspace_mcp_status`; models cannot approve, edit config or enable/disable servers.

## Global MCP migration

The Global MCP tab matches rows to registered workspaces by their `cwd`:

- Matched and no same-named server in the workspace: **Migrate to this workspace** writes `<workspace>/.dsh/mcp.json` and removes the row from the mist-sdk managed block of `~/.dsh/cordis.patch.yml`.
- The workspace already has a same-named server: only **Clean global** is offered; workspace config is not overwritten.
- Rows with `!!js`, credential references, OAuth or `env`/`headers`, and rows outside the mist-sdk managed block: display-only, marked as needing separate handling.
- Rows with no matching workspace: display-only, no migrate button.

## Security

Default approval starts the MCP commands declared in a workspace. Use the default only for trusted repositories; for untrusted ones set `trust.mode: prompt` or disable the servers in the UI first.

## Known limitations

- Each session and each subagent mounts its own MCP instance, so process count grows with sessions/subagents.
- If mounting has not finished before the first message of a new session, that first turn may not yet see the workspace's MCP tools.
- There is no interactive OAuth authorization UI yet; the `oauth` config is passed through. SSE / WebSocket are unsupported.
- Global migration only handles `@deepseek-ai/dsh-mcp-client` rows in `$DSH_HOME/cordis.patch.yml`; `mcp-manager.servers`, official connector rows, and read-only configs from other agents are not migrated.
