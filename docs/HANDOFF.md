# 交接说明（切到本目录继续工作）

## 现在在哪、有什么

- 本地目录：`D:\01_Code\github\dsh-mcp-workspace`（git 已初始化，分支 `main`）。
- 远端仓库：https://github.com/anwesc/dsh-mcp-workspace（公开；远端目前只含初始提交，本地后续提交未推送，按需推送）。
- 文档：`README.md`、`docs/PLAN.md`（方案 v1.5）、`docs/RESEARCH.md`、`docs/M0-PROBE.md`、`docs/M1.md`、`docs/M2.md`、`docs/M3.md`、`docs/M4.md`、`docs/INSTALL.md`、`docs/HANDOFF.md`、`.gitignore`、`LICENSE`。
- **M0 已完成**：判定采用纯 per-agent 挂载（Web preset 会话不能 bindScopeParent 到工作区）；隔离 `McpClientHost` 只做 validate/probe；子代理经 `parentSession` 回溯工作区并单独挂载。细节与证据见 `docs/M0-PROBE.md`。
- **M1 已完成**：`src/model.js`、五个 adapter、`src/merge.js`、`src/variables.js`、`src/config.js`、测试 fixture/单测。细节见 `docs/M1.md`。
- **M2 已完成**：`src/runtime.js` + `index.js`（真实 Host 入口，提供 `ctx.workspaceMcp` 服务与 `snapshot()`）；per-agent/per-server 插件 fiber + 隔离 host；父链解析子代理、新建会话短重试、`agent/disposed` 释放、`fs.watch` 热重挂、全局同名跳过；`idleTimeoutMs` 默认 0（关）。21 项单测全过；Desktop live 验证记录见 `docs/M2.md`。
- **M3 已完成**：`src/trust.js`（SHA-256 指纹批准存储）、`src/server.js`（同源 HTTP API `/workspace-mcp/api`）、`client.js`（MCP 管理页，locale/主题 token）、运行时按批准过滤；默认 prompt，可配 `trust.mode: auto`。27 项单测全过；真实浏览器 UI 验收见 `docs/M3.md`。管理页入口已改为左侧边栏「插件」下面、插件市场上面 order 0.8 的「MCP 管理」（`sidebar.panellist` + `main`），不再挂到全局 Settings；管理页按工作区切换，服务器行有批准等操作，编辑区有格式说明/示例/填入模板；会话顶部右侧新增 MCP 状态按钮，点击展开当前会话工作区的 MCP 管理浮层（服务器列表与批准/测试等操作，另有「全部工作区」入口）。原右侧栏 MCP 标签页已移除。
- **M4 已完成（0.1.0）**：只读工具 `workspace_mcp_status`、测试连接/重试（API+UI）、OAuth 配置透传说明、`docs/INSTALL.md`、`npm pack --dry-run` 通过；28 项单测全过；live 子代理验证只读状态工具返回 connected/approved 并实际调用探针成功。
- **遗留（非阻塞）**：设置页"保存"、侧栏"重试""停用/启用"按钮未点验（后端/单测已覆盖）；交互式 OAuth 授权 UI 未做；未发布 npm。`probe`/`restart` 已 live 验证（`.scratch/m4verify/`）。详见 `docs/M4.md`。

## 跑测试

```powershell
pnpm install   # 首次；安装 smol-toml、yaml（node_modules 已在 .gitignore）
pnpm test      # node --test，离线
```

本地 link 到 profile 时注意 `pnpm-workspace.yaml` 的 `autoInstallPeers: false`：宿主包（`@deepseek-ai/dsh-mcp-client`/`dsh-scope` 等）必须由 profile 解析层指向 DSH 安装里的同一实例，不能在 repo 的 `node_modules` 里装副本。live 测试用的临时探针在 `.scratch/`（不入库，测完从 profile 卸载）。

## 怎么切过来（点选）

1. 打开 DeepSeek Harness 主界面。
2. 左侧工作区栏点 **添加工作区**（或工作区下拉里的新增入口），选择文件夹 `D:\01_Code\github\dsh-mcp-workspace`。
3. 在该工作区下 **新建会话**，先把 `docs/PLAN.md` 和 `docs/RESEARCH.md` 丢给新会话读，再让它从 M0 开始。

命令行可选：`dsh web` 启动后，在浏览器里重复上面的第 2、3 步即可；工作区也可以直接指向该目录。

## 新会话开场可以直接用的提示词

> 读 README.md、docs/PLAN.md、docs/RESEARCH.md。这是 dsh-mcp-workspace 项目，目标是工作区级 MCP 管理插件。现在从 PLAN 里的 M0 探针开始：先写最小插件验证（1）工作区作用域里再建 McpClientHost 会不会被全局同名服务顶掉（2）工具可见性是否只对目标工作区会话/子代理（3）createScope + bindScopeParent 在 Web preset 会话上的行为与回退（4）agent/created 时 workspaceRegistry.resolveBySession 是否可用。把验证结果和结论写回 docs/，再决定 M1 怎么走。

## 已定的设计（细节见 PLAN）

- 工作区声明默认读 `<工作区>/.dsh/mcp.json`（可写）；只读兼容 Claude Code `.mcp.json`、Cursor `.cursor/mcp.json`、VS Code `.vscode/mcp.json`、Codex `.codex/config.toml`，DSH 优先级最高。
- 只支持 stdio + streamable-http；sse/ws 及未映射字段明确报出，不静默丢。
- 仓库配置默认批准（`trust.mode: auto`），可在管理页/会话顶部浮层逐个停用；停用记录持久化（`.dsh/mcp.json` 写 `enabled`，只读来源存 `disabled.json`）。可显式配置 `trust.mode: prompt` 改回人工批准（绑 SHA-256 指纹）。模型工具只读（v1 仅 `workspace_mcp_status`）。
- 挂载：纯 per-agent（每个会话及每个子代理各一份 MCP 实例，挂 `agent.ctx`）；`agent/created` 解析工作区并挂载，新建顶层会话短暂重试，空闲释放、热重挂。不依赖 `createScope`/`bindScopeParent` 绑定 agent key。
- 界面：会话顶部 MCP 管理浮层 + 左侧边栏「MCP 管理」独立页（仅编辑 `.dsh/mcp.json`）；状态/批准/停用记录存 `$DSH_HOME/dsh-mcp-workspace/`。
- 全局迁移：管理页顶部列出 `~/.dsh/cordis.patch.yml` 的 `@deepseek-ai/dsh-mcp-client` 行，按 `cwd` 匹配工作区；可单条迁移或（同名重复时）仅清理全局；`!!js`/凭据/OAuth/env/headers 仅展示；当前 mist-sdk 的 bench/serial/msp 三条已识别且工作区 `.mcp.json` 已有同名项。
- 工程：bundle 插件（`cordis.patch.yml` 一行 Host + `./client`），依赖宿主自带包，不打包宿主副本。

## 环境与约束

- 目标宿主：DSH **0.4.0-rc.2**，Desktop profile `desktop`；安装目录在 `D:\Software\DeepSeek Harness\resources\app.asar\dsh\`（ASAR 内，原生 grep/ls 读不到，用运行时 Electron + `ELECTRON_RUN_AS_NODE=1` 或 DSH 的文件读取）。
- 本机已装 `dsh-skill-mcp-panel@2.4.4`（全局面板），不要再装同一批 server 的重复插件；不要把 `dsh-project-mcp` / `dsh-mcp-more-panel` 与本插件同时启用来跑同一批文件。
- 本机 GitHub CLI 已登录账号 `anwesc`；仓库默认分支 `main`。
- 提交习惯：改动先提交到本地仓库；推送由用户决定（本次初始提交已按要求推送）。
- 临时文件与脚本只放工作区根 `.scratch/`（已在 .gitignore）。
- 探针插件与日志留在本地 `.scratch/probe/`（未入库）；已从 Desktop profile 卸载，相关测试会话已从工作区移除（少量空白 live agent 残留在宿主内存里，重启即清）。

## 待确认（开工前可再定）

- `.agents/mcp.json` 是否也需要直接读取（本方案 v1 未纳入）。
- 已定：默认 `trust.mode = auto`（默认批准、可逐个停用）；`trust.mode: prompt` 为显式配置的人工批准模式。
