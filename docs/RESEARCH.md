# 调研记录（2026-12-31）

运行环境：DeepSeek Harness 0.4.0-rc.2，Desktop profile `desktop`（安装位于 `D:\Software\DeepSeek Harness\resources\app.asar\dsh\`，Web GUI `http://127.0.0.1:54727`）。

## 一、宿主事实（核对自 0.4.0-rc.2 的 README / 源码 / 运行时服务目录）

- `@deepseek-ai/dsh-mcp-client` 的 `McpClientHost`（`src/host.ts`）：
  - `new McpClientHost(ctx)` 在传入的 ctx 下提供 `mcpClientHost` 服务；`mount(config)` 在该 ctx 的 fiber 下挂一个 mcp-client 实例，工具用 `mcp__<serverName>__<rawName>` 注册进该 ctx 对应作用域。
  - README 明确支持"按 agent 挂载"（"a plugin that mounts servers per Agent"）；独立作用域可复用同一个 `serverName`（按注册作用域隔离）。
  - `validate` / `probe` / `authorization` 都在 host 上。
  - 运行时全局已有一个 `mcpClientHost`（由 `dsh-mcp-manager` 创建）→ 子作用域再建同名服务是否冲突，是 M0 必须验证的点。
- 全局 `@deepseek-ai/dsh-mcp-manager`：只治理 profile 全局面（"Global plane only"）；`register` 的服务器随插件生命周期；无项目/工作区作用域。
- 官方连接器导入（`@deepseek-ai/dsh-client-ui-connectors` 的 `connectors` 服务）只读 5 个**用户级**文件（Codex `~/.codex/config.toml`、Claude Code `~/.claude.json`、Kimi Code、ZCode、Antigravity），明确不读仓库内 `.mcp.json`、`.codex/config.toml` 等。
- `@deepseek-ai/dsh-scope`：`createScope(ctx, key)` 生成带作用域的 ctx（注册对其可见且随其销毁）；`bindScopeParent(key, parent)` 把 key 的父级绑一次（已绑定则抛错）；工具注册经 agent.ctx 只对该 agent 可见。
- `agent/created`：串行、被 await 的事件（监听器完成前 creation 不返回），签名 `(payload: { agent; source; signal? })`；异常会失败化创建 → 监听器里不要因 MCP 失败而抛出。
- `agent/pre-step`：`ctx.tools.getAll(agent)` 在每步前抓取；工具注册后下一步可见。
- 工作区（`@deepseek-ai/dsh-workspace`）：`workspaceRegistry.list()/get()/resolveBySession()`；`workspaceRegistry.environments.mainDirectory(project.defaultEnvironmentId)` 取主目录；工作区=会话分组+环境资源，会话归项目固定（"a session stays in its project whatever directory it works in"）。
- `@deepseek-ai/dsh-tools`：注册走 `ctx.tools.register`，按作用域（scope）路由；`restrict()` 可按 agent 收紧；每步前 `getAll(agent)` 快照。
- 运行时服务目录里存在 `mcpManager`、`mcpAccounts`、`mcpClientHost`、`connectors`、`workspaces`/`workspaceRegistry`、`workspaceFiles`、`workingDirectory` 等。
- 已装 profile 插件里包含 `dsh-skill-mcp-panel@2.4.4`（全局面板 + 按工作区开关工具，不按项目定义服务器）与 `dshmarket@1.89.3`（社区市场）。

## 二、社区市场里的相近插件

来源：dsh-market 的目录 `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`（2026-12-31 抓取，9584 条；条目名/版本/兼容范围以当时目录为准）。市场简介与 npm 上的 README 已核对。

| 插件 | 版本 / 规模 | 能力 | 不足 |
|---|---|---|---|
| [dsh-project-mcp](https://github.com/borgez/dsh-project-mcp) | 0.9.0，3★，30 天 2832 下载，engines `>=0.3.0-rc.1` | 按项目 `.dsh/mcp.json`（`localFiles`/`globalFiles` 可配）；`createScope` + `bindScopeParent` 按项目共享实例（Web preset 会话退化为每会话一份）；首轮懒挂载、空闲释放；右侧栏 Tab + 设置页；`${VAR}` / `${input:...}` 变量链（项目 `.dsh/.env` → `.env` → 进程环境 → 凭据文件）；OAuth；诊断/重试/探活 | 只读 DSH 的 JSON 形状（`mcpServers` / `servers` / 裸 map），不解析 Codex TOML 等；无人工批准/指纹门禁；编辑仅限已有条目（不能新增/删除） |
| [dsh-mcp-more-panel](https://github.com/xuanfenglajiao/dsh-mcp-more-panel) | 0.1.0，0★，30 天 563 下载，engines `>=0.2.2-rc.1` | 按项目读取 9 种配置（Codex `.codex/config.toml` 只读、Claude `.mcp.json`、`.agents/mcp.json`、Cursor `.cursor/mcp.json`、VS Code `.vscode/mcp.json`、Gemini CLI、ZCode、pi、`.dsh/mcp.json`）并合并；仓库配置默认待批准，批准绑 SHA-256（命令/参数/cwd/env/url/headers 等，变化即失效并停止）；写回保留未知字段/缩进/BOM；2 秒内热重挂；测试连接；全局+项目两作用域 | v0.1.0 很新、周下载量低；只支持 stdio + Streamable HTTP（不支持 SSE/OAuth）；README 仍写"未发布 npm、本地目录安装"（实际 npm 已有包）；明确不能与 dsh-project-mcp / dsh-mcp-autoload 同装 |
| [@wingsky-1/dsh-mcp-manager](https://github.com/wingsky-1/dsh-plugin-hub) | 0.2.15，33★，30 天 2281 下载，engines `0.4.0-rc.1` | 按有效工作目录分项目级/全局两级；项目配置存 `<项目>/.dsh/@wingsky-1/dsh-mcp-manager/mcp.json`；工作空间隔离；项目级默认经中间层收敛为 4 个原子工具（`ws_mcp_list/detail/search/call`）；可粘贴 mcpServers JSON 导入 | 只适配 **0.4.0-rc.1**（当前宿主为 0.4.0-rc.2）；不扫描别家配置文件；自定义配置路径/中间层有锁定 |
| [dsh-mcp-autoload](https://github.com/micln/dsh-mcp-autoload) | 0.6.3，2★，engines `>=0.2.1-0 <0.4.0` | 项目 `.agents/mcp.json`，每会话各自作用域挂载，会话结束断开；stdio + Streamable HTTP | 声明范围不含 0.4.0-rc.2；单格式；不共享 |
| [dsh-project-plugins](https://github.com/DenAbr/dsh-project-plugins) | 0.1.0，0★，engines `^0.3.0-rc.4` | 用 `.dsh/cordis.patch.yml` 为每个项目配插件和 MCP；工作区信任确认；运行实例共享 | 非常新；走整个 cordis patch 面，非 MCP 专用 |
| [dsh-workspace-scope](https://github.com/Ri0n72Y/dsh-workspace-scope) | 0.5.4，6★，engines `>=0.2.1-rc.2` | 按工作区启停已有 Skill 与 MCP 工具 | 只是启停开关，不按项目定义服务器 |
| [dsh-cap-manager](https://github.com/easun-zhu/dsh-cap-manager) | 1.3.0，2★，engines `>=0.2.1-rc.2` | 全局/Profile/项目三作用域管理 MCP 与技能；状态、工具数、导入导出、回收站 | 未核对源码 |

本机已装：`dsh-skill-mcp-panel@2.4.4`（0.4.0-rc.2 环境可运行）——全局面板 + 按工作区禁用/启用工具，不能按项目定义服务器。

## 三、结论

- 需求（工作区级 + 多格式兼容 + 信任门禁）在社区已有接近实现：`dsh-mcp-more-panel` 覆盖了"多格式 + 指纹批准"，`dsh-project-mcp` 覆盖了"项目级共享 + 懒挂载 + 面板"。
- 决定自研：要同时拥有可控的 adapter、信任模型、界面与对 0.4.0-rc.2 的适配；思路可借鉴，代码不复制。

## 四、M0 探针实测（2026-12-31，详见 [M0-PROBE.md](M0-PROBE.md)）

在运行中的 Desktop profile（0.4.0-rc.2，Electron 44.11.5 / Node 24.22.3）用最小插件 + 自写 stdio MCP 服务实测，补全/修正了上面的宿主事实：

- **Cordis 服务不随 scope 隔离**：`new McpClientHost(scope.ctx)` 直接抛 `service "mcpClientHost" has been registered at <McpServerManager>`；`scope.ctx.isolate('mcpClientHost')` 后可建隔离 host（作用域 tag 保留，全局不变，`validate()` 可用）。`dsh-mcp-client` 的 `host.mount()` 本质是 `ownerContext.plugin(McpClient, config)`，可以直接在任意 scope ctx 上调用。
- **工具按 scope 层路由**：per-agent（`agent.ctx.plugin(McpClient, config)`）挂载只对该 agent 可见；工作区作用域（用 workspace 对象当 key 建 scope）挂的层对 Web preset 会话不可见；只有 agent 的 scope 链里包含该工作区 key 才可见。子代理不继承父 agent 层工具（子代理绑到父的 preset generation，`samePresetAsParent: true`）。
- **preset 绑定时机**：Agent scope key 就是 Agent 对象（`dsh-agent-loop/src/agent.ts` `createScope(loopCtx, this)`）；`agentPresets.mount()` 在 setup 阶段就 `bindScopeParent(agentKey, generation.key)`，之后对 agent key 再 `bindScopeParent(agent, workspaceKey)` 必抛 `already bound`（`dsh-scope` 只能绑一次）。所以 Web preset 会话不可能挂到工作区共享层。
- **`resolveBySession` 时序**：新建顶层会话在 `agent/created` 时返回 `undefined`（sessionController 先创建 Agent，再 `workspace.attachSession`）；实测约 20ms 后（attach 完成）可解析。已有/已挂载会话可用。子代理会话不计入任何工作区（`undefined`），要沿 `session.header.parentSession` 回溯父会话；`dsh-session-environment` 也这么做。`agent/pre-step` 时顶层已可解析。
- **工具快照早于 `agent/pre-step`**：`dsh-agent-loop/src/agent.ts` 先 `ToolStep.capture(ctx.tools, agent)`，再跑 `agent/pre-step` waterfall；在 pre-step 里挂载的工具当步不可见。子代理应在 `agent/created` 监听里 await 挂载完成（创建会 await 监听器）。
- **serverName 占用按 scope 计**（`dsh-mcp-client/src/index.ts` 的 `activeServerNames` 以 `scopeOf(ctx)` 为 key）：同一 serverName 可同时存在于不同 agent 作用域；全局 root 作用域与 agent 作用域同名并存时，同名工具按"最近层优先"，agent 层会盖住全局层。
- **工程注意**：本地 link 插件导入 `@deepseek-ai/dsh-scope` / `@deepseek-ai/dsh-mcp-client` 时，必须在 `package.json` 的 `peerDependencies` 里声明，才会被 profile-resolution 解析到 DSH 安装里的同一模块实例（否则 `ERR_MODULE_NOT_FOUND`；自带副本会因模块级 WeakMap/Symbol 不共享而破坏 scope）。
- **会话清理**：`sessionController.create` 不暴露 AgentHandle；对活跃写入中的会话直接 `workspaceRegistry.deleteSession` 报 `SessionAlreadyOwnedError`。自己 `ctx.agents.create` 保留 handle，清理时先 `handle.dispose()` 再删；子代理会话不属工作区，不能直接按工作区删。
