# dsh-workspace-mcp

工作区级 MCP 管理插件（DeepSeek Harness）。每个工作区自带一份 MCP 声明，只对该工作区的会话生效；直接读取 Claude Code、Cursor、VS Code、Codex 的 MCP 配置格式；仓库里的服务器默认要人工批准后才运行。

> 状态：**规划阶段**，代码尚未开始。下一步是 M0 探针，见 [docs/PLAN.md](docs/PLAN.md)。

## 文档

- [docs/PLAN.md](docs/PLAN.md) — 完整方案：范围、挂载模型、配置来源、信任模型、界面、里程碑、风险。
- [docs/RESEARCH.md](docs/RESEARCH.md) — 前期调研：DSH 0.4.0-rc.2 的宿主能力、市面上相近插件及取舍。
- [docs/HANDOFF.md](docs/HANDOFF.md) — 切换到此目录继续工作时的交接说明。

## 目标能力（摘要）

- 配置来源：可写 `<工作区>/.dsh/mcp.json`；只读兼容 `.mcp.json`（Claude Code）、`.cursor/mcp.json`、`.vscode/mcp.json`、`.codex/config.toml`。
- 作用域：按工作区共享 MCP 实例（`createScope` + `bindScopeParent`，Web 会话退化时每会话一份），首轮懒挂载、空闲释放、热重挂。
- 信任：仓库配置默认"待批准"，批准绑定 SHA-256 指纹；模型工具只读，不能写配置或批准。
- 界面：右侧栏「MCP」Tab（当前工作区）+ 设置页（所有工作区，编辑 `.dsh/mcp.json`）。

## 相关插件（调研见 RESEARCH）

- `dsh-project-mcp` — 最接近的现成方案（项目级 `.dsh/mcp.json`，按项目共享）。
- `dsh-mcp-more-panel` — 直接读 9 种配置 + SHA-256 批准。
- `dsh-skill-mcp-panel` — 本机已装的全局 MCP/技能管理面板（非项目级定义）。
