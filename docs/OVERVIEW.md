# MCP Workspace

Manage MCP servers per workspace in DeepSeek Harness. A workspace's declarations apply only to sessions and subagents in that workspace, and common MCP configs from Claude Code, Cursor, VS Code, Codex and GitHub Copilot are read in place.

## Where to find it

- **MCP button in the session header**: shows running / error / stopped counts for the current workspace (non-zero counts only); click to open the MCP management popover for that session, with disable/enable, test connection, retry and details.
- **MCP management in the left sidebar** (below Plugins, order 0.8):
  - **Workspaces** tab: search workspaces, edit `.dsh/mcp.json`, and manage servers for the selected workspace.
  - **Global MCP** tab: lists global rows in `~/.dsh/cordis.patch.yml`; rows whose `cwd` matches a workspace can be migrated one at a time, or cleaned from global only when the workspace already has a same-named server.

## Default behavior

- Servers are approved and mounted by default; each can be disabled/enabled from the UI.
- Set `trust.mode: prompt` to require manual approval (approval is bound to a config fingerprint).
- Only `.dsh/mcp.json` is written; `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` and `.codex/config.toml` are read-only compatibility sources.
- `stdio` and `streamable-http` are supported; SSE / WebSocket rows report an error and are not mounted.
- The only model-facing tool is the read-only `workspace_mcp_status`; models cannot approve, edit config or enable/disable servers.

## Note

Default approval starts the MCP commands declared in a workspace. For untrusted repositories, use `trust.mode: prompt` or disable the servers first. Global migration handles plain rows inside the mist-sdk managed block; rows with `!!js`, credentials, OAuth, or env/headers are displayed only and need separate handling.
