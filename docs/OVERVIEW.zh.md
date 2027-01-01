# MCP 工作区

在 DeepSeek Harness 中按工作区管理 MCP 服务器：每个工作区的声明只对该工作区的会话和子代理生效，直接读取 Claude Code、Cursor、VS Code、Codex / GitHub Copilot 的常见 MCP 配置。

## 入口

- **会话顶部 MCP 按钮**：显示当前工作区的运行 / 异常 / 停止计数（只显示非零项）；点击展开该会话的 MCP 管理浮层，可停用/启用、测试连接、重试、查看详情。
- **左侧「MCP 管理」**（「插件」下面，order 0.8）：
  - **工作区** 页签：搜索工作区，编辑 `.dsh/mcp.json`，管理该工作区的服务器。
  - **全局 MCP** 页签：列出 `~/.dsh/cordis.patch.yml` 的全局条目，按 `cwd` 匹配工作区后支持单条迁移或仅清理全局重复项。

## 默认行为

- 服务器默认批准并随会话创建自动挂载；可在界面逐个停用/启用。
- 需要人工批准时显式配置 `trust.mode: prompt`（批准绑定配置指纹）。
- 只写 `.dsh/mcp.json`；`.mcp.json`、`.cursor/mcp.json`、`.vscode/mcp.json`、`.codex/config.toml` 只读兼容。
- 支持 `stdio` 与 `streamable-http`；SSE / WebSocket 条目只报错，不挂载。
- 只有只读工具 `workspace_mcp_status` 暴露给模型，不能批准、写配置或启停。

## 注意

默认批准会自动启动配置里的 MCP 命令。不信任的仓库请改用 `trust.mode: prompt`，或先停用对应服务器。全局迁移只处理 mist-sdk 受管块里的普通条目；含 `!!js`、凭据、OAuth 或 `env`/`headers` 的条目只展示，需单独处理。
