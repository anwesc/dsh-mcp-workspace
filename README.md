# dsh-mcp-workspace

工作区级 MCP 管理插件（DeepSeek Harness）。把 MCP 服务器的归属从"全局"下沉到工作区：每个工作区可以有自己的 MCP 声明，只对该工作区里的会话和子代理生效。

- 直接读取 Claude Code、Cursor、VS Code、Codex / GitHub Copilot 常见的 MCP 配置格式，不需要先转换格式。
- 服务器默认批准并自动挂载，可在界面里逐个停用/启用；显式配置 `trust.mode: prompt` 可改回人工批准。
- 会话顶部提供当前工作区的 MCP 管理浮层，左侧边栏提供独立的「MCP 管理」页（工作区 / 全局 MCP 两个页签）。
- 支持把 `~/.dsh/cordis.patch.yml` 里的全局 MCP 按 `cwd` 迁移到对应工作区，或只清理与工作区重复的全局条目。

> 目标宿主：DeepSeek Harness 0.4.0-rc.2（已在 Desktop profile `desktop` 验证）。

## 安装

在 DeepSeek Harness 中：

1. 左侧 **Plugins** → **Add plugin**，选择本仓库根目录（含 `package.json`）。
2. 确认插件 **dsh-mcp-workspace** 已启用；如提示刷新页面，按提示刷新。
3. 左侧边栏「插件」下面会出现 **MCP 管理**（order 0.8）。

也可以使用 DSH CLI：

```sh
dsh plugin add dsh-mcp-workspace@0.2.2
```

> 插件从宿主安装里解析 `@deepseek-ai/dsh-mcp-client`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-workspace` 等宿主包；仓库里不要另装这些 peer 的副本（`pnpm-workspace.yaml` 已设 `autoInstallPeers: false`）。
>
> 详细点选步骤、配置示例和限制见 [docs/INSTALL.md](docs/INSTALL.md)。

## 使用

### 会话顶部

会话顶部右侧的 **MCP** 按钮显示当前工作区的状态计数：

- 绿色：运行中（已连接 / 连接中）
- 红色：异常
- 灰色：已停用

只显示非零计数；没有服务器时只显示一个状态点。点击按钮在会话顶部展开当前会话的 MCP 管理浮层，可对服务器 **停用/启用、测试连接、重试、查看详情**；`trust.mode: prompt` 下还会有 **批准/撤销批准**。浮层里的「全部工作区」进入左侧「MCP 管理」页。

### 左侧「MCP 管理」页

- **工作区** 页签：左侧搜索工作区（名称 / 目录 / 完整路径）；右侧查看该工作区的服务器状态和配置。支持测试连接、重试、停用/启用、详情，以及编辑 `.dsh/mcp.json`（带格式说明、示例和「填入示例模板」）。
- **全局 MCP** 页签：列出 `~/.dsh/cordis.patch.yml` 里的全局 `@deepseek-ai/dsh-mcp-client` 行，每页 8 条。

全局迁移规则：

- 根据全局条目的 `cwd` 匹配已注册工作区；匹配到的可单条 **迁移到此工作区**（写入 `<工作区>/.dsh/mcp.json`，并从 `~/.dsh/cordis.patch.yml` 的 mist-sdk 受管块移除该行）。
- 目标工作区已有同名服务器（例如 `.mcp.json` 里已有）时，只提供 **仅清理全局**，不覆盖工作区配置。
- 带 `!!js`、凭据引用、OAuth、`env`/`headers` 的条目，以及不在 mist-sdk 受管块里的行只展示并标记「需单独处理」。
- 没有匹配到工作区的条目只展示，不提供迁移按钮。

## 工作区配置文件

可写文件是 `<工作区>/.dsh/mcp.json`（本插件的 DSH 原生格式）：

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

兼容的其他工具配置只读读取，不修改源文件：

| 工作区文件 | 原生读取方 | 本插件 |
|---|---|---|
| `.dsh/mcp.json` | DSH（需本插件） | 可读写 |
| `.mcp.json` | Claude Code、GitHub Copilot（Copilot harness） | 只读 |
| `.cursor/mcp.json` | Cursor | 只读 |
| `.vscode/mcp.json` | VS Code 旧 Local harness（已弃用；Copilot 可转发部分条目） | 只读 |
| `.codex/config.toml` | Codex | 只读 |

同名冲突优先级（低 → 高）：`.mcp.json` < `.cursor/mcp.json` < `.vscode/mcp.json` < `.codex/config.toml` < `.dsh/mcp.json`。只支持 `stdio` 与 `streamable-http`；SSE / WebSocket 条目会报"不支持传输"，不会挂载。

`${VAR}` 按 `项目 .dsh/.env` → `项目 .env` → 进程环境 → `$DSH_HOME/.credentials.yaml` 顺序解析；`${input:NAME}` 取插件配置里的 `inputs`；`${credential:REF}` 原样交给宿主 mcp-client。

## 配置与状态

默认配置：

```yaml
trust:
  mode: auto   # 默认批准，可逐个停用
```

改成人工批准：

```yaml
trust:
  mode: prompt
```

批准记录与停用记录存放在 `$DSH_HOME/dsh-mcp-workspace/`：

- `approvals.json`：`prompt` 模式下的指纹批准记录。
- `disabled.json`：只读来源（其他 agent 的配置文件）的停用覆盖。
- `.dsh/mcp.json` 里的条目停用时写回其 `enabled` 字段。

## 安全说明

默认批准意味着：打开一个包含 MCP 声明的工作区时，其中的服务器会随新会话自动启动。只对信任的仓库使用默认模式；不信任的仓库请配置 `trust.mode: prompt`，或在界面里先停用服务器。模型侧只有只读工具 `workspace_mcp_status`，不能批准、写配置或启停服务器。

## 环境要求与限制

- 每个会话及其子代理各自挂载一份 MCP 实例，进程数随会话/子代理增长。
- 新建会话在第一条消息前如果挂载尚未完成，第一步可能还看不到该工作区的 MCP 工具（几十毫秒窗口）。
- 交互式 OAuth 授权 UI 尚未提供，只透传 `oauth` 配置；SSE / WebSocket 不支持。
- 全局 MCP 迁移当前只扫描 `$DSH_HOME/cordis.patch.yml` 的 `@deepseek-ai/dsh-mcp-client` 行；`mcp-manager.servers` 与官方连接器行尚未纳入自动迁移，只读兼容的其他 agent 配置也不会被迁移写回。

## 开发

```sh
pnpm install
pnpm test
```

发版通过 GitHub Actions：push 一个 `vX.Y.Z` tag 会跑测试、校验版本并用 npm Trusted Publishing 发布，详见 [docs/release.md](docs/release.md)。

更多资料：

- [docs/DETAIL.zh.md](docs/DETAIL.zh.md) — 插件页概述（中文）。
- [docs/DETAIL.md](docs/DETAIL.md) — plugin page overview (English).
- [docs/release.md](docs/release.md) — CI 与发版流程。
- [docs/PLAN.md](docs/PLAN.md) — 完整设计、里程碑与已知取舍。
- [docs/INSTALL.md](docs/INSTALL.md) — 安装与详细使用说明。
- [docs/HANDOFF.md](docs/HANDOFF.md) — 开发交接。

## 许可

MIT
