# MCP 工作区

在 DeepSeek Harness 中按工作区管理 MCP 服务器：每个工作区的声明只对该工作区的会话和子代理生效，并直接读取 Claude Code、Cursor、VS Code、Codex / GitHub Copilot 的常见 MCP 配置。

## 入口

- **会话顶部 MCP 按钮**：显示当前工作区的运行（绿）/ 异常（红）/ 已停用（灰）计数，只显示非零项；点击展开当前会话的 MCP 管理浮层，可停用/启用、测试连接、重试、查看详情，以及进入「全部工作区」。
- **左侧「MCP 管理」**（「插件」下面，order 0.8）：
  - **工作区** 页签：顶部搜索框按名称、目录或完整路径实时过滤；右侧查看该工作区的服务器状态、诊断与配置，可编辑 `.dsh/mcp.json`（带格式说明、示例和「填入示例模板」）。
  - **全局 MCP** 页签：列出 `~/.dsh/cordis.patch.yml` 里的全局 `@deepseek-ai/dsh-mcp-client` 条目，每页 8 条，支持上一页/下一页。

## 配置来源

| 工作区文件 | 读取方 | 本插件 |
|---|---|---|
| `.dsh/mcp.json` | DSH（本插件） | 可读写 |
| `.mcp.json` | Claude Code、GitHub Copilot | 只读 |
| `.cursor/mcp.json` | Cursor | 只读 |
| `.vscode/mcp.json` | VS Code 旧 Local harness | 只读 |
| `.codex/config.toml` | Codex | 只读 |

同名冲突优先级（低 → 高）：`.mcp.json` < `.cursor/mcp.json` < `.vscode/mcp.json` < `.codex/config.toml` < `.dsh/mcp.json`。

可写的 `.dsh/mcp.json` 示例：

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

`${VAR}` 按 项目 `.dsh/.env` → 项目 `.env` → 进程环境 → `$DSH_HOME/.credentials.yaml` 的优先级解析；`${input:NAME}` 取插件配置里的 `inputs`；`${credential:REF}` 原样交给宿主 mcp-client。

## 默认行为

- 服务器默认批准并随会话自动挂载，可在界面逐个停用/启用。需要人工批准时，在插件配置里显式写 `trust.mode: prompt`，批准会绑定配置指纹。
- `.dsh/mcp.json` 条目的停用写回其 `enabled` 字段；只读来源的停用覆盖记录在 `$DSH_HOME/dsh-mcp-workspace/disabled.json`。
- 批准记录存放在 `$DSH_HOME/dsh-mcp-workspace/approvals.json`。
- 支持 `stdio` 与 `streamable-http` 传输；SSE / WebSocket 条目只报错，不挂载。
- 模型侧只有只读工具 `workspace_mcp_status`，不能批准、写配置或启停服务器。

## 全局 MCP 迁移

全局 MCP 页签按条目的 `cwd` 匹配已注册工作区：

- 匹配到且工作区没有同名服务器：提供 **迁移到此工作区**，写入 `<工作区>/.dsh/mcp.json` 并从 `~/.dsh/cordis.patch.yml` 的 mist-sdk 受管块移除该行。
- 目标工作区已有同名服务器：只提供 **仅清理全局**，不覆盖工作区配置。
- 带 `!!js`、凭据引用、OAuth、`env`/`headers` 的条目，以及不在 mist-sdk 受管块里的行：只展示并标记「需单独处理」。
- 匹配不到工作区的条目只展示，不提供迁移按钮。

## 安全说明

默认批准会自动启动配置里的 MCP 命令。只对信任的仓库使用默认模式；不信任的仓库请配置 `trust.mode: prompt`，或在界面里先停用对应服务器。

## 已知限制

- 每个会话及其子代理各自挂载一份 MCP 实例，进程数随会话/子代理增长。
- 新建会话在第一条消息前如果挂载尚未完成，第一步可能还看不到该工作区的 MCP 工具。
- 交互式 OAuth 授权 UI 尚未提供，只透传 `oauth` 配置；SSE / WebSocket 不支持。
- 全局迁移只处理 `$DSH_HOME/cordis.patch.yml` 的 `@deepseek-ai/dsh-mcp-client` 行；`mcp-manager.servers` 与官方连接器行尚未纳入，其他 agent 的只读配置也不会被迁移写回。
