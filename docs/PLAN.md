# 方案：dsh-mcp-workspace（工作区级 MCP 管理插件）

状态：规划 v1.5（2026-12-31，M0–M4 已完成；见 [M0-PROBE.md](M0-PROBE.md)、[M1.md](M1.md)、[M2.md](M2.md)、[M3.md](M3.md)、[M4.md](M4.md)、[INSTALL.md](INSTALL.md)）。目标宿主：DeepSeek Harness 0.4.0-rc.2（Desktop profile `desktop`）。

## 1. 目标与不做的

**目标**：一个工作区级 MCP 管理插件——
- 每个工作区自带一份 MCP 声明，只对该工作区内工作的会话生效（子代理一并继承）。
- 能直接读 Claude Code / Cursor / VS Code / Codex 的 MCP 配置格式，不强制先转格式。
- 每个工作区的 MCP 声明默认批准（可逐个停用；显式配置 `trust.mode: prompt` 可改回人工批准）。
- 有管理界面（会话顶部 MCP 管理浮层覆盖当前会话工作区 + 左侧边栏「MCP 管理」独立页覆盖全部工作区，order 0.8）和只读诊断工具。

**不做（v1）**：SSE / WebSocket 传输；写回别家工具的配置文件；跨机器远程工作区；跨 agent 的 MCP 进程池（宿主无此 API）；MCP prompt 模板（宿主不支持）。

## 2. 挂载模型（M0 结论后定稿）

- **挂载粒度**：每个 agent（会话一份，每个子代理也各一份）在 `agent.ctx` 上直接挂 MCP 实例：`agent.ctx.plugin(McpClient, config)`（等价于 `McpClientHost.mount`）。插件卸载/agent 释放时 dispose 对应 fiber。
- **为什么不用工作区共享**：M0 实测 Web preset 会话的 agent key 在 setup 阶段已被 `agentPresets` 绑定到 preset generation，再 `bindScopeParent(agent, workspaceKey)` 抛 `scope key is already bound to a parent`；工作区作用域里的工具层对 preset 会话不可见。详见 [M0-PROBE.md](M0-PROBE.md)。不再尝试共享，也不占用 agent key 的一次性父绑定。
- **子代理**：子代理不继承父 agent 作用域里的工具（它绑到父的 preset generation），所以子代理也要单独挂一份；其工作区归属沿 `session.header.parentSession` 回溯（子代理会话本身不被 `resolveBySession` 识别）。
- **Host 服务**：插件自己建一个隔离的 `McpClientHost`：`new McpClientHost(ctx.isolate('mcpClientHost'))`，只用于 `validate` / `probe` / `authorization`；未隔离的 ctx 里直接 `new McpClientHost(scope.ctx)` 会与全局 `mcpClientHost`（`McpServerManager`）冲突抛错。
- **工作区身份**：`workspaceRegistry.resolveBySession(sessionId)`；子代理走父会话链；目录取 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`；worktree / 切换 cwd 的会话继承主工作区配置（不按 cwd 重新找项目）。
- **生命周期**：`agent/created` 解析工作区并挂载；子代理在监听器内有界 await 挂载完成（创建会 await 监听器，`activationWaitMs` 默认 5s，超时后台继续）；新建顶层会话在 `agent/created` 时尚未 attach 到工作区，监听器返回后做短暂重试（实测约 20ms 后可解析）再挂载。`agent/pre-step` 只做身份校验/兜底，**不能依赖当步可见**（工具快照在 pre-step 之前已捕获）。`agent/disposed` 释放；空闲超时释放默认关闭（`idleTimeoutMs: 0`，开启后下一轮首步有工具可见性竞态）；文件变化用 `fs.watch`（不可递归/出错时退化为 `fs.watchFile` 轮询）+ 250ms 防抖重挂。
- **与全局同名**：per-agent 作用域与全局 root 作用域可同名共存（`activeServerNames` 按 scope 隔离）；工具同名时 agent 层会盖住全局层。默认策略仍是"全局优先"：挂载前查全局 `mcp-manager` 当前服务器，有同名就跳过并在面板标"被全局覆盖"（配置项可改）。

## 3. 配置来源与格式映射

可写（本插件编辑的）：
- `<工作区>/.dsh/mcp.json` — `{ "mcpServers": { "<name>": { ... } } }`，字段为 DSH mcp-client 配置：`transport`/`command`/`args`/`env`/`cwd`/`url`/`headers`/`oauth`/`toolLoading`/`reconnect`/超时等。也接受 Claude 风格 `type: "stdio"|"http"` 与省略 `transport`（按有无 `url` 推断）。

只读兼容（固定优先级，低 → 高；同名后者覆盖前者，DSH 原生最高）：
1. `.mcp.json` — Claude Code（`mcpServers`，`type: stdio|http|sse`）
2. `.cursor/mcp.json` — Cursor（`mcpServers`，`url`/`command`，`envFile`）
3. `.vscode/mcp.json` — VS Code（`servers`，`inputs` + `${input:NAME}`）
4. `.codex/config.toml` — Codex（TOML `[mcp_servers.<name>]`，`command`/`args`/`env`/`env_vars`/`url`/`bearer_token_env_var`/`http_headers`/`cwd`/`enabled`/超时）
5. `.dsh/mcp.json` — 本插件原生

（`.agents/mcp.json` 暂不纳入，后续可按需加。）

每个格式一个 adapter（`src/adapters/<format>.js`），输出统一内部模型：
`{ name, transport: 'stdio'|'streamable-http', command?, args?, env?, cwd?, url?, headers?, enabled, oauth?, reconnect?, toolLoading?, catalogDescriptionMaxLength?, toolCallTimeoutMs?, startupTimeoutMs?, closeTimeoutMs?, expandTemplates?, failOnStartupError?, maxInstructionBytes?, source: {file, key}, diagnostics[], unmapped[] }`。诊断项 `{ severity: 'error'|'warning', code, message, field? }`；`toMcpClientConfig(server)` 产出宿主 `McpClientHost.validate`/`McpClient` 可直接接收的配置。

口径：
- 只支持 stdio 与 streamable-http；sse/ws 等 → 该条目标"不支持传输"，不挂载。
- 不支持的字段（tool allow/deny、autoApprove、`envFile` 等）在面板标"未映射"，不静默丢。
- 坏条目只影响自己（error 行），不拖累同文件其他服务器。
- 服务器名需匹配 `[A-Za-z0-9_-]{1,32}`；不符合的标错误（不自动改名，避免工具名漂移）。

变量解析（在挂载前，按值所在字段：command/args/env/cwd/url/headers）：
- `${VAR}`：项目 `.dsh/.env` → 项目 `.env` → Host 进程环境 → DSH 凭据文件（`$DSH_HOME/.credentials.yaml`），解析不到 → 该条 error，不挂载。
- `${input:NAME}`：插件配置里的 `inputs`（值可由用户填，存插件侧）。
- `${credential:REF}`：原样透传给 mcp-client（`expandTemplates: true`）。
- `.env` 只读，不回写；面板里对密钥做掩码显示。

## 4. 信任与安全

- 默认批准（`trust.mode: auto`）：工作区配置里的可挂载服务器会被自动挂载；用户可在管理页/会话顶部浮层逐个点「停用」。
- 停用立即卸载对应 MCP 实例；重新启用后恢复挂载。`.dsh/mcp.json` 条目写回其 `enabled` 字段；只读来源（Claude/Cursor/VS Code/Codex）的停用记录存 `$DSH_HOME/dsh-mcp-workspace/disabled.json`，不改源文件。
- 可显式配置 `trust.mode: prompt` 改回人工批准：批准记录 = 服务器名 + 所在工作区 + 定义指纹 SHA-256（覆盖 command、args、cwd、env、url、headers、transport 等）；任一字段变化 → 指纹不匹配 → 批准失效、运行中实例停掉，回到待批准。
- 模型工具没有批准、写配置或启停的能力（v1 仅只读 `workspace_mcp_status`）。
- 批准记录与停用记录等插件状态存 `$DSH_HOME/dsh-mcp-workspace/`（或 DSH storage 服务），不写入仓库。

## 5. 界面与工具

- **会话顶部 MCP 管理浮层**（`conversation.session.header.utilities` 按钮 + fixed 浮层）：只显示当前会话所属工作区的服务器；状态（连接中/已连接/失败/待批准/需要重新批准/被全局覆盖/不支持/错误）、工具数量、来源文件、变量缺失原因；操作：批准、开关、重试、测试连接（one-shot probe）、查看未映射字段；另有「全部工作区」入口打开左侧「MCP 管理」页。不再注册右侧栏 MCP 标签页。
- **全局 MCP 迁移**：管理页扫描 `~/.dsh/cordis.patch.yml` 的 `@deepseek-ai/dsh-mcp-client` 行，按 `cwd` 推断所属工作区；单条迁移写入该工作区 `.dsh/mcp.json` 并从 mist-sdk 受管块移除；工作区已有同名项时只清理全局；`!!js`、凭据、OAuth、env/headers 及非受管块条目仅展示。
- **左侧边栏「MCP 管理」独立页**（`sidebar.panellist` order 0.8 + `main` 面板）：左侧工作区列表、右侧选中工作区的服务器与配置；服务器行有批准/撤销批准/测试连接/重试/启用停用；编辑 `.dsh/mcp.json` 带格式说明、示例与「填入示例模板」（只写本插件原生文件；别家只读）。
- Host 服务通过同源 JSON HTTP 路由 `/workspace-mcp/api` 暴露给浏览器（M3 决策：无构建步骤，未用 Typert `@Remote`；见 M3.md）。
- agent 工具：v1 只提供只读的 `workspace_mcp_status`（当前工作区的服务器、状态、诊断）。不提供写配置/批准的工具。

## 6. 工程结构

```
dsh-mcp-workspace/
  package.json            # name, version, engines.dsh, dsh.client, dsh.bundle.patch, exports ./client, peerDependencies（宿主包）
  cordis.patch.yml        # 插一行 Host 插件
  index.js                # Host 入口（ESM JS，无构建步骤）
  src/index.js            # Host：服务、生命周期、scope、RPC
  src/model.js            # 统一内部模型与诊断
  src/adapters/*.js       # claude / cursor / vscode / codex / dsh-native
  src/merge.js            # 五来源合并与优先级
  src/variables.js        # ${VAR} / ${input:NAME} / ${credential:REF} 解析
  src/trust.js            # 指纹与批准存储（M3）
  src/runtime.js          # 挂载/释放/热重挂；per-agent McpClient 插件封装
  src/client.js           # 左侧栏 MCP 管理页 + 会话顶部 MCP 管理浮层（作为 ./client 导出）
  tests/                  # 纯函数单测 + fixture 配置
  docs/                   # 本目录
```

- 依赖宿主已提供的 `@deepseek-ai/dsh-mcp-client`（`McpClientHost`/`McpClient` 插件）、`@deepseek-ai/dsh-scope`、`@deepseek-ai/dsh-workspace`、`@deepseek-ai/dsh-tools` 等；**不打包宿主副本**，并在 `peerDependencies` 里声明用到的 `@deepseek-ai/dsh-*` 包，让 profile 解析层把它们落到 DSH 安装里的同一模块实例（见 M0-PROBE 额外发现 4）。
- 仅有的第三方运行依赖预期是 TOML 解析（`smol-toml`）；测试用 Node 内置 `node --test`，不引测试框架。
- 临时文件放工作区根 `.scratch/`，不入库。

## 7. 里程碑

- **M0 探针（已完成，2026-12-31）**：结论见 [M0-PROBE.md](M0-PROBE.md)：
  1. 作用域里直接 `new McpClientHost(scope.ctx)` 不是被顶掉，而是抛同名服务冲突；`scope.ctx.isolate('mcpClientHost')` 后可用（全局不变）。
  2. 工具可见性按 agent 作用域隔离正确（目标工作区可见、其他工作区不可见、跨 key 查询为 undefined）；工作区作用域层对 preset 会话不可见；子代理不继承父 agent 工具，需单独挂载。
  3. Web preset 会话的 agent key 已被 preset 绑定，`bindScopeParent(agent, workspaceKey)` 抛 `already bound`；回退 per-agent 挂载正常。
  4. `agent/created`：新建顶层会话 `resolveBySession` 暂不可用（attach 之后约 20ms 才可解析）；已有会话可用；子代理恒为 undefined，需经 `parentSession` 回溯。`agent/pre-step` 时顶层可用，但工具快照已在 pre-step 前捕获。
  判定：采用**纯 per-agent 挂载**；1 用隔离 host 解决；其余设计不变。
- **M1 配置解析层（已完成，2026-12-31）**：纯函数，离线单测（不接宿主、不挂 MCP）。实现口径与测试覆盖见 [M1.md](M1.md)；运行时见 M2。
  - 工程骨架：`package.json`（`dsh.bundle.patch`、`exports`、`engines.dsh`、`peerDependencies`）、`src/model.js`、`src/adapters/{claude,cursor,vscode,codex,dsh-native}.js`、`src/merge.js`、`src/variables.js`、`tests/fixtures/`；ESM JS + JSDoc，无构建步骤，`node --test` 跑测试。
  - 五个来源：Claude `.mcp.json`、Cursor `.cursor/mcp.json`、VS Code `.vscode/mcp.json`（含 `inputs`/`${input:NAME}`）、Codex `.codex/config.toml`（`smol-toml`）、本插件 `.dsh/mcp.json`；低→高优先级合并，同名覆盖；只做只读解析，M1 不写文件。
  - 统一模型见 §3；`type: 'stdio'|'http'` 归一化；省略 transport 按有无 `url` 推断；sse/ws → 标"不支持传输"；名称不合 `[A-Za-z0-9_-]{1,32}` → error 条目；坏条目隔离。
  - 未映射字段（工具 allow/deny、autoApprove、`envFile` 等）按条目列出，不静默丢。
  - 变量解析（纯函数，可注入环境/文件内容）：`${VAR}` 顺序 项目 `.dsh/.env` → 项目 `.env` → 进程环境 → `$DSH_HOME/.credentials.yaml`；`${input:NAME}` 取配置 inputs；`${credential:REF}` 原样透传；缺失变量 → 该条 error，不挂载；掩码留给 M3。
  - 验收：五种格式 fixture（含坏条目、未映射字段、sse/ws、缺变量、非法名称、同名优先级覆盖）全部离线通过；不依赖宿主运行时；函数尽量同步纯函数。
- **M2 运行时（已完成，2026-12-31）**：`src/runtime.js` + `index.js` 接入宿主；每 (agent, server) 一个 fiber（隔离 host.validate + host.mount）；父链解析子代理、新建会话短重试；`agent/disposed` 释放、热重挂、全局同名跳过（`mcpManager`）；`ctx.workspaceMcp.snapshot()` 供 M3 面板使用。21 项单测全过；Desktop live 验证：本会话/新会话/子代理可见且子代理实际调用成功、其他工作区不可见、改名/删除 `.dsh/mcp.json` 热重挂生效。细节见 [M2.md](M2.md)。**尚未有信任门禁，不能常驻真实工作区。**
- **M3 信任门禁 + 界面/API（已完成，2026-12-31）**：`src/trust.js`（SHA-256 指纹、按工作区/服务器的批准记录、默认 prompt、可配 auto）、`src/server.js`（同源 `/workspace-mcp/api`：状态、approve/revoke、setEnabled、writeNative）、`client.js`（右侧栏 MCP Tab：状态/批准/撤销/开关/诊断；设置页：列出全部工作区并编辑 `.dsh/mcp.json`）、运行时按批准过滤并 `refresh`。27 项单测全过；live 验证 prompt 不挂载 → 批准指纹后挂载 → 撤销后消失，客户端 slot `dsh-mcp-workspace/tab` 与 `settings.section: workspace-mcp` 已注册 active。细节/偏离见 [M3.md](M3.md)。
- **M4 工具/诊断/文档/打包（已完成，2026-12-31）**：只读 agent 工具 `workspace_mcp_status`、API/界面"测试连接"（仅已批准条目）与"重试"（`runtime.restart`）、OAuth 配置透传说明、`docs/INSTALL.md` 点选安装/使用文档、`package.json` 0.1.0 与 `npm pack --dry-run` 校验（27 文件）。28 项单测全过；live 验证子代理调用 `workspace_mcp_status` 得到 `m4probe [connected] approved=true` 并实际调用 `mcp__m4probe__ping` 成功。详见 [M4.md](M4.md)。
- **真实浏览器 UI 验收（2026-12-31，CUA）**：右侧栏 MCP Tab 打开、批准、测试连接、详情、撤销批准全部点验通过；设置页 MCP 管理列出全部工作区、可编辑 `.dsh/mcp.json` 并显示未保存标记。
- **遗留（非阻塞）**：设置页"保存"、侧栏"重试""停用/启用"按钮未点验（后端/单测已覆盖）；交互式 OAuth 授权 UI 未做；未发布 npm。详见 [M4.md](M4.md)。

## 8. 风险

- 已不再依赖 `createScope`/`bindScopeParent` 挂载；隔离 `McpClientHost` 是 rc 宿主行为，封装在 `src/runtime.js` 一处。
- per-agent 挂载 → 进程数随会话和子代理增长（`npx`/`uvx` 类 stdio 服务器更明显）；用"空闲释放 + 懒挂载 + 可关单条"缓解；子代理各自一份实例，回收跟随子代理释放。空闲释放默认关闭（开启后下一轮首步有可见性竞态）。
- 新建顶层会话的首步竞态：工作区在创建后约 20ms 才 attach，MCP 挂载约 80ms 完成；M2 已做 `[0,20,60,150,400,1000]ms` 短重试，但用户若抢在挂载完成前发首条消息，首步仍可能看不到工具；`agent/pre-step` 不能保证当步可见。
- **M2 尚无信任门禁**：仓库里的 `.mcp.json`、`.codex/config.toml` 等会被直接挂载。M3 接上"默认待批准 + 指纹"前，插件不得常驻真实工作区。
- 宿主包必须通过 `peerDependencies` 由 profile 解析层落到 DSH 安装里的同一模块实例，不能自带副本（dsh-scope 的 scope tag/父链是模块私有状态）。
- 变量解析会读取项目 `.env`，密钥会进内存但不落盘、不进日志；面板掩码显示。
- 宿主 mcp-client 只支持 stdio/streamable-http，兼容其他工具时 sse 等条目只能报"不支持"。

## 9. 与现有插件的关系

- 自己做的原因：格式 adapter、信任模型、界面都完全受控，跟随宿主版本维护；可参考现有插件的公开思路（仅借鉴，不复制代码）。
- 参考：`dsh-project-mcp`（工作区作用域共享 + 懒挂载 + 面板）、`dsh-mcp-more-panel`（多格式读取 + SHA-256 批准）、`dsh-skill-mcp-panel`（本机已装的全局面板，不能与之重复挂同名 server）。
