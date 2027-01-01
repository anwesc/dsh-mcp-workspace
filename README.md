# dsh-mcp-workspace

工作区级 MCP 管理插件（DeepSeek Harness）。每个工作区自带一份 MCP 声明，只对该工作区的会话生效；直接读取 Claude Code、Cursor、VS Code、Codex 的 MCP 配置格式；服务器默认批准并运行，可在界面里逐个停用（显式配置 `trust.mode: prompt` 才改回人工批准）。

> 发布包名、仓库名、目录名均为 **`dsh-mcp-workspace`**（npm 上的 `dsh-workspace-mcp` 已被另一个项目占用，不要装错）。

> 状态：**M0–M4 已完成**（2026-12-31），版本 0.2.0：默认批准（可在管理页/会话顶部浮层逐个停用）、会话顶部 MCP 管理浮层、左侧边栏独立「MCP 管理」页（order 0.8）、全局 MCP 迁移/清理、工作区搜索与全局分页、同源 API、测试连接/重试、只读状态工具，已通过 `npm pack --dry-run`；真实浏览器 UI 已验收主流程（批准、测试连接、详情、撤销批准、管理页展示）。交互式 OAuth 授权 UI 与部分按钮（保存/重试/启停）未点验（见 [docs/M4.md](docs/M4.md)）。

## 文档

- [docs/PLAN.md](docs/PLAN.md) — 完整方案：范围、挂载模型、配置来源、信任模型、界面、里程碑、风险。
- [docs/RESEARCH.md](docs/RESEARCH.md) — 前期调研：DSH 0.4.0-rc.2 的宿主能力、市面上相近插件及取舍。
- [docs/M0-PROBE.md](docs/M0-PROBE.md) — M0 探针结论：作用域 host、工具可见性、preset 绑定、`resolveBySession` 时序。
- [docs/M1.md](docs/M1.md) — M1 配置解析层：五个 adapter、统一模型、合并、变量解析与离线单测。
- [docs/M2.md](docs/M2.md) — M2 运行时：per-agent 挂载、子代理/新会话解析、热重挂与 live 验证记录。
- [docs/M3.md](docs/M3.md) — M3 信任门禁、右侧栏 Tab、设置页、同源 HTTP API 与 live 验证记录。
- [docs/M4.md](docs/M4.md) — M4 只读状态工具、测试连接/重试、OAuth 透传说明、打包与遗留项。
- [docs/INSTALL.md](docs/INSTALL.md) — 点选安装与使用说明（Plugins → Add plugin、批准、MCP 管理页）。
- [docs/HANDOFF.md](docs/HANDOFF.md) — 切换到此目录继续工作时的交接说明。

## 目标能力（摘要）

- 配置来源：可写 `<工作区>/.dsh/mcp.json`；只读兼容 `.mcp.json`（Claude Code）、`.cursor/mcp.json`、`.vscode/mcp.json`、`.codex/config.toml`。
- 挂载：M0 实测 Web preset 会话不能共享工作区实例 → 纯 per-agent 挂载（每个会话及其子代理各一份），`agent/created` 挂载、空闲释放、热重挂。
- 信任：默认批准（`trust.mode: auto`），可在管理页/会话顶部浮层逐个停用；停用记录持久化在 `$DSH_HOME/dsh-mcp-workspace/disabled.json`（`.dsh/mcp.json` 条目写回 `enabled`）。可显式配置 `trust.mode: prompt` 改为人工批准（批准绑 SHA-256 指纹）。模型工具只读，不能写配置或启停。
- 界面：会话顶部 MCP 管理浮层（当前会话工作区）+ 左侧边栏「MCP 管理」独立页（「工作区 / 全局 MCP」页签；工作区支持名称/路径搜索；全局列表分页，每页 8 条；工作区可编辑 `.dsh/mcp.json`）。
- 迁移：管理页列出 `~/.dsh/cordis.patch.yml` 的全局 `@deepseek-ai/dsh-mcp-client` 行，按 `cwd` 匹配工作区后支持单条迁移；工作区已有同名时只清理全局；`!!js`/凭据/OAuth/env/headers 条目仅展示。

## 相关插件（调研见 RESEARCH）

- `dsh-project-mcp` — 最接近的现成方案（项目级 `.dsh/mcp.json`，按项目共享）。
- `dsh-mcp-more-panel` — 直接读 9 种配置 + SHA-256 批准。
- `dsh-skill-mcp-panel` — 本机已装的全局 MCP/技能管理面板（非项目级定义）。
