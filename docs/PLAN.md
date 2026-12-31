# 方案：dsh-workspace-mcp（工作区级 MCP 管理插件）

状态：规划定稿 v1（2026-12-31）。目标宿主：DeepSeek Harness 0.4.0-rc.2（Desktop profile `desktop`）。

## 1. 目标与不做的

**目标**：一个工作区级 MCP 管理插件——
- 每个工作区自带一份 MCP 声明，只对该工作区内工作的会话生效（子代理一并继承）。
- 能直接读 Claude Code / Cursor / VS Code / Codex 的 MCP 配置格式，不强制先转格式。
- 仓库里的配置默认要人批准才启动（防"克隆即执行任意命令"）。
- 有管理界面（右侧栏当前工作区 + 设置页全部工作区）和只读诊断工具。

**不做（v1）**：SSE / WebSocket 传输；写回别家工具的配置文件；跨机器远程工作区；跨 agent 的 MCP 进程池（宿主无此 API）；MCP prompt 模板（宿主不支持）。

## 2. 挂载模型

- 用 `@deepseek-ai/dsh-scope` 的 `createScope(ctx, workspaceKey)` 建工作区作用域，MCP 实例挂里面；`bindScopeParent(agent, key)` 把会话挂到它下面 → **一个工作区一份实例**，多个会话与子代理共享。无人使用时释放。
- 已知边界（来自 dsh-project-mcp 的公开说明）：Web 端每个会话的 scope 已被 agent preset 占为父级，不能再挂到工作区层 → 自动退化为该会话在自己的作用域挂一份。能共享就共享，不能就每会话一份。
- 工作区身份取 `workspaceRegistry.resolveBySession(sessionId)`，目录取 `workspaceRegistry.environments.mainDirectory(project.defaultEnvironmentId)`；worktree / 切换 cwd 的会话继承主工作区配置（不按 cwd 重新找项目）。
- 惰性挂载：`agent/created` 只登记；会话首个 turn 时挂载（`agent/pre-step` 等待 `activationWaitMs` 的挂载就绪，超时不阻步进）；`agent/disposed` 或空闲超时释放；文件变化用 `fs.watch`（不可递归时退化为目录 watch + 轮询）+ 防抖重挂。
- 与全局 `@deepseek-ai/dsh-mcp-manager` 同名冲突：默认全局优先，面板标注"被全局覆盖"（配置项可改）。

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

每个格式一个 adapter（`src/adapters/<format>.ts`），输出统一内部模型：
`{ name, transport: 'stdio'|'streamable-http', command?, args?, env?, cwd?, url?, headers?, enabled, timeout?, oauth?, source: {file, key}, diagnostics[] }`。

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

- 工作区文件里的服务器默认"待批准"（pending），不启动、不注册工具。
- 面板里展示完整命令/参数/工作目录/环境变量/请求头后由用户点批准；模型工具没有批准与写配置的能力。
- 批准记录 = 服务器名 + 所在工作区 + 定义指纹 SHA-256（覆盖 command、args、cwd、env、url、headers、transport 等）。任一字段变化 → 指纹不匹配 → 批准失效、运行中实例停掉，回到待批准。
- "开关"（enabled）与"批准"分离：关闭不删批准，重新批准不自动启用。
- 批准记录与插件状态存 `$DSH_HOME/dsh-workspace-mcp/`（或 DSH storage 服务），不写入仓库。
- 可配 `trust.mode`：默认 `prompt`；`auto` 跳过人工批准（仅当用户显式配置时）。

## 5. 界面与工具

- **右侧栏 Tab「MCP」**（`ctx.sidebarRightTabs` + `sidebar.right.pane.tab`）：只显示当前会话所属工作区的服务器；状态（连接中/已连接/失败/待批准/需要重新批准/被全局覆盖/不支持/错误）、工具数量、来源文件、变量缺失原因；操作：批准、开关、重试、测试连接（one-shot probe）、查看未映射字段。
- **设置页**（MCP 管理）：列出所有已知工作区与各自合并后的配置；编辑/新增/删除 `.dsh/mcp.json` 的条目（只写本插件原生文件；别家只读）。
- Host 服务通过 `@Remote` 暴露给浏览器（参考官方 `connectors` 服务模式）。
- agent 工具：v1 只提供只读的 `workspace_mcp_status`（当前工作区的服务器、状态、诊断）。不提供写配置/批准的工具。

## 6. 工程结构

```
dsh-workspace-mcp/
  package.json            # name, version, engines.dsh, dsh.client, dsh.bundle.patch, exports ./client
  cordis.patch.yml        # 插一行 Host 插件
  index.js / src/index.ts # Host：服务、生命周期、scope、RPC
  src/adapters/*.ts       # claude / cursor / vscode / codex / dsh-native
  src/trust.ts            # 指纹与批准存储
  src/runtime.ts          # 挂载/释放/热重挂；McpClientHost 封装
  src/client.ts           # 右侧栏 Tab + 设置页（编译为 ./client）
  tests/                  # 纯函数单测 + fixture 配置
  docs/                   # 本目录
```

- 依赖宿主已提供的 `@deepseek-ai/dsh-mcp-client`（`McpClientHost`）、`@deepseek-ai/dsh-scope`（`createScope`/`bindScopeParent`）、`@deepseek-ai/dsh-workspace`、`@deepseek-ai/dsh-tools` 等；**不打包宿主副本**。
- 临时文件放工作区根 `.scratch/`，不入库。

## 7. 里程碑

- **M0 探针（半天，先做）**：在测试工作区写一个最小插件，验证：
  1. 工作区作用域里的 `new McpClientHost(scope.ctx)` 会不会被全局已存在的 `mcpClientHost` 服务顶掉；顶掉就改用隔离上下文或直接 `scope.ctx.plugin(McpClient, config)`。
  2. 工具可见性：只出现在目标工作区的会话与子代理里，别的会话看不到。
  3. `createScope` + `bindScopeParent` 在 Web 会话（preset 父级）上的行为：是否退化为每会话一份，退化是否正常。
  4. `agent/created`/`agent/pre-step` 时 `workspaceRegistry.resolveBySession` 是否可用。
  结论：若 1 或 3 不可行 → 退化为纯 per-agent 挂载，其余设计不变。
- **M1**：adapter + 配置解析（纯函数，离线单测：五种格式的 fixture、坏条目、未映射字段、变量解析）。
- **M2**：运行时（懒挂载/共享/释放/热重挂）+ 与全局同名策略。
- **M3**：信任存储与指纹 + 右侧栏 Tab + 设置页 + 远程 API。
- **M4**：OAuth 透传、诊断、文档、安装说明（`dsh plugin add` / 本地 link 安装）、发布打包。

## 8. 风险

- `createScope`/`bindScopeParent` 是较底层的宿主能力，rc 版本间可能变动 → M0 先验，且封装在一处。
- Web 会话共享可能退化为每会话一份 → 进程数随会话增长（`npx`/`uvx` 类 stdio 服务器更明显）；用"空闲释放 + 懒挂载 + 可关单条"缓解。
- 变量解析会读取项目 `.env`，密钥会进内存但不落盘、不进日志；面板掩码显示。
- 宿主 mcp-client 只支持 stdio/streamable-http，兼容其他工具时 sse 等条目只能报"不支持"。

## 9. 与现有插件的关系

- 自己做的原因：格式 adapter、信任模型、界面都完全受控，跟随宿主版本维护；可参考现有插件的公开思路（仅借鉴，不复制代码）。
- 参考：`dsh-project-mcp`（工作区作用域共享 + 懒挂载 + 面板）、`dsh-mcp-more-panel`（多格式读取 + SHA-256 批准）、`dsh-skill-mcp-panel`（本机已装的全局面板，不能与之重复挂同名 server）。
