# M0 探针结论（2026-12-31）

运行环境：DeepSeek Harness **0.4.0-rc.2**，Desktop profile `desktop`，Electron 44.11.5 / Node 24.22.3，Web GUI `http://127.0.0.1:54727`。

探针插件 `dsh-workspace-mcp-probe` 写在 `.scratch/probe/`（不入库；测完已停止并从 profile 卸载）。它挂了一个最小 stdio MCP 服务（工具 `mcp__wsprobe__ping`），并另外用 `serverName: wsprobe_ws` 在工作区作用域挂一层做对照（`mcp__wsprobe_ws__ping`）。对照工作区：目标 `dsh-mcp-workspace` 与另一个工作区 `fix-ci`，外加当时存活的 3 个其他工作区会话。

## 结论速览

| # | 问题 | 实测结论 | 对设计的影响 |
|---|---|---|---|
| 1 | 工作区作用域里 `new McpClientHost(scope.ctx)` 会不会被全局同名服务顶掉 | **不会静默顶掉，而是直接抛错**：`service "mcpClientHost" has been registered at <McpServerManager>`。改用 `scope.ctx.isolate('mcpClientHost')` 后可以正常建 host，作用域 tag 保留，全局 host 不受影响 | 可行。隔离 host 只用于 `validate` / `probe` / `authorization`；真正挂载用 `scopeCtx.plugin(McpClient, config)`（即 host.mount 的内部做法） |
| 2 | 工具可见性是否只对目标工作区会话 / 子代理 | 按 **agent 作用域**挂载时：目标工作区会话看得到，另一个工作区会话看不到，`tools.get(name, 另一 agent 的 key)` 为 `undefined`。按**工作区作用域**挂载时：所有 preset 会话（包括目标工作区）都看不到。子代理**不会**自动继承父 agent 的工具，必须单独为它挂载 | 工具本身能正确隔离，但必须挂在 agent 作用域；子代理是独立 agent，也要各挂一份自己的 |
| 3 | `createScope` + `bindScopeParent` 在 Web preset 会话上的行为与回退 | Web 会话的 agent key 在 setup 阶段已被 `agentPresets` 绑定到 preset generation；再 `bindScopeParent(agent, workspaceKey)` 抛 `scope key is already bound to a parent`。回退为在 `agent.ctx` 上挂载完全正常（见 2） | **采用纯 per-agent 挂载**。不抢 agent key 的一次性父绑定；也不再尝试把工作区层塞进 preset 会话的 scope 链 |
| 4 | `agent/created` / `agent/pre-step` 时 `workspaceRegistry.resolveBySession` 是否可用 | **新建顶层会话**：`agent/created` 时 `resolveBySession` 为 `undefined`（工作区 attach 发生在创建返回之后；实测约 20ms 后可解析）。**已有/已挂载会话**：可解析。**子代理**：`resolveBySession(子代理 id)` 永远是 `undefined`，要经 `session.header.parentSession` 回溯父会话（父在目标工作区则子也归它）。**第一次 `agent/pre-step`**：顶层会话已能解析 | 子代理在 `agent/created` 里走父链路解析并在监听器内 await 挂载；新建顶层会话在 created 后短暂重试；`agent/pre-step` 可用于身份校验/兜底，但不能指望当步就立刻看到工具（见下） |

## 1. 作用域里的 `McpClientHost` 与全局同名服务

- Cordis 的 `provide()` 按 **isolation label** 检查重名（`@deepseek-ai/cordis/src/reflect.ts`：`if (this.store[key]) throw new Error('service "${name}" has been registered at <...>')`）。`dsh-scope` 只给 ctx 打 scope tag 供 scope-aware 注册表按层路由，**不会隔离 Cordis 服务**（`dsh-scope` README 的 Known Limitations 也写明这一点）。全局 `mcpClientHost` 已由 `McpServerManager` 提供，因此作用域 ctx 里再 `new` 同名服务会撞 label。
- 实测（探针日志 `e1_host_conflict`）：
  - `globalHostPresent: true`；`scopeTagIsKey: true`（`createScope(ctx, key)` 的 tag 正确）；
  - `direct: { ok: false, error: 'service "mcpClientHost" has been registered at <McpServerManager>' }`；
  - `isolated: { ok: true, scopeTagPreserved: true, isolatedServiceVisibleAfterTick: true, isolatedValidateOk: true, scopeCtxStillResolvesSomeHost: true, globalImplUnchanged: true }`；
  - 全局 service 记录的 uid 在操作前后都是 157、provider fiber 为 `McpServerManager`。
- 隔离 host 在刚构造完的同一 tick 里 `get` 不到（provider fiber 还没 ACTIVE），等一个 tick 后可见，`validate()` 可正常返回解析后的配置。
- 另一个直接做法：`scope.ctx.plugin(McpClient, config)`（`dsh-mcp-client/src/host.ts` 的 `mount()` 就是 `this.ownerContext.plugin(McpClient, config)`）。探针的所有实际挂载都用这个方式，全部成功。
- `serverName` 的占用按 `scopeOf(ctx)` 隔离（`dsh-mcp-client/src/index.ts` 的 `activeServerNames`），所以同一个 `wsprobe` 可同时存在于工作区层和多个 agent 层互不冲突。

## 2. 工具可见性

- 工具注册按 `scopeOf(ctx)` 进层；读视图沿 agent 的 scope 链（`dsh-tools/src/index.ts` 的 `ScopedLayers` / `visible`）。实测：
  - 目标工作区测试会话 `tools.getAll` 有 `mcp__wsprobe__ping`；另一工作区测试会话没有；`tools.get(PROBE_TOOL, 另一 agent key)` 为 `false`、对目标 agent key 为 `true`。
  - 已有 3 个存活会话（2 个其他工作区、1 个目标工作区）同样只有目标工作区那个拿到了工具。
  - 工作区作用域挂的 `mcp__wsprobe_ws__ping`：所有存活会话（含目标工作区）`seesWorkspaceLayerTool: false`。只有一个**新建的合成 key** 经 `bindScopeParent(viewerKey, workspaceKey)` 之后才能看到它（`hasWorkspaceProbeTool: true`）。这证明机制本身工作，只是 preset 会话的链里没有工作区 key。
- 子代理（`origin: "subagent"`，`parentSession` 指向父会话）：
  - `agent/created` 时 `selfWorkspaceId: null`（子代理会话不计入任何工作区）、`workspaceVia: "parent:<父会话 id>"`、`samePresetAsParent: true`、挂载前 `tools: []`——**没有继承父 agent 作用域里的工具**；
  - 探针在 `agent/created` 监听里给子 agent 的 ctx 挂载并 await 完成后，子代理第一个 `agent/pre-step` 的可见工具里有 `mcp__wsprobe__ping`。
  - 原因：子代理的 scope key 是它自己，经 `agentPresets.composeFrom(childCtx, parent.ctx)` 绑到**父的 preset generation**（`dsh-subagent/src/child-agent.ts`），不会绑到父 agent 的 key。

## 3. `createScope` + `bindScopeParent` 在 Web preset 会话上

- Agent 的 scope key 就是 Agent 对象本身（`dsh-agent-loop/src/agent.ts`：`this.scope = createScope(loopCtx, this)`）。
- 每次创建/复用 Agent 时 `agentPresets.mount(agentCtx, resolvedId)`（`dsh-api-session-controller/src/agent.ts` 的 `composeAgent`）在 `agent/created` 之前就执行 `bindScopeParent(agentKey, generation.key)`（`dsh-agent-preset-registry/src/index.ts` 的 `join`）。绑定只能做一次，重绑要原 binder 返回的 `ScopeParentBinding`。
- 实测对当前会话、新建的目标工作区会话、新建的其他工作区会话尝试 `bindScopeParent(agent, workspaceKey)`，全部抛 `dsh-scope: scope key is already bound to a parent; re-linking requires the binding returned by the original bind`。
- 回退行为正常：在同一批会话上改为 `agent.ctx.plugin(McpClient, config)` 挂载后，`mcp__wsprobe__ping` 只出现在目标工作区会话及其自己的子代理里（见 2），解除挂载/插件卸载时工具消失。
- **结论**：Web preset 会话不可能按工作区共享一份实例；按 PLAN 的退化约定执行，**v1 统一走纯 per-agent 挂载**（会话一份、子代理各自一份）。不做"探测到无 preset 就共享"的分支，避免占用 agent key 的一次性父绑定后，用户再切/选 preset 时把 `agentPresets.mount` 弄崩。

## 4. `agent/created` / `agent/pre-step` 时的 `workspaceRegistry.resolveBySession`

- 新建顶层会话（实测由 `ctx.agents.create` + preset setup + `workspace.attachSession` 复刻 sessionController 流程；sessionController 源码同样是先 `createSession` 再 `await workspace.attachSession(sessionId)`，见 `dsh-api-session-controller/src/commands.ts`）：
  - `agent/created` 事件里 `workspace: null`、`selfWorkspaceId: null`、`workspaceVia: "none"`；
  - 创建返回并 attach 后，20ms 的轮询解析到目标工作区（`workspaceVia: "self"`）；这次挂载在约 80ms 内 ready 并出现在工具列表。
  - 也就是说：**新顶层会话在 `agent/created` 时不能依赖 `resolveBySession`**；需要短重试（或等 attach 后某个时机）。
- 已有/已挂载会话（插件加载时正在运行的 3 个会话）：`resolveBySession` 直接可用（`workspaceVia: "self"`）。
- 子代理：`resolveBySession(子代理会话 id)` 返回 `undefined`（日志 `selfWorkspaceId: null`）；沿 `session.header.parentSession` 找到父会话后，`resolveBySession(父会话 id)` 返回目标工作区（`workspaceVia: "parent:<父会话 id>"`）。`dsh-session-environment` 对子代理也用同样的父链回退（`src/index.ts` 的 `followedAtTurnStart`）。
- `agent/pre-step`：顶层会话已能解析到工作区；子代理经父链也能。但见下面的时序提醒。

## 额外发现（会影响 M1/M2 的实现）

1. **工具快照早于 `agent/pre-step`**：`dsh-agent-loop/src/agent.ts` 先 `ToolStep.capture(this.loopCtx.tools, this)`，之后才 `waterfall('agent/pre-step', ...)`。所以在 `agent/pre-step` 里才注册/挂载的工具**不会**出现在这一步，要到下一步才可见。子代理要在 `agent/created` 监听里 `await` 挂载完成（创建是串行 await 监听器的）；新建顶层会话在 attach 后尽快挂载。正常 UI 流程是"先新建空白会话 → 再输入"，探测到 20ms 解析、~80ms 挂载完成，首步前通常就绪；但极端抢跑时第一步可能看不到工具，属于 M2 要处理的边界。
2. **Cordis 服务隔离只看 `ctx.isolate()`**，`dsh-scope` 的 tag 只管 scope-aware 注册表。`ctx.get()` 返回的是 traceable 代理，**不要用 `===` 比较服务实例身份**；要拿原始 impl 可用根 ctx 的 `ctx.reflect._getImpl(name)`（探针用 uid 确认全局 host 未变）。
3. **同名 server 与全局 `mcp-manager` 可以共存**：全局 manager 在未打 tag 的 root 作用域；per-agent 挂载在 agent 作用域，`activeServerNames` 分开计。工具层按"最近层优先"解析同名工具，agent 层会盖住全局层——所以 PLAN 的"默认全局优先"得由本插件在挂载前按名字查 mcp-manager 当前已有的服务器并跳过（面板标"被全局覆盖"）。这条留到 M2 实现，不在 M0 范围内验证。
4. **本地 link 插件的宿主包解析**：`@deepseek-ai/dsh-scope`、`@deepseek-ai/dsh-mcp-client` 这类作用域内共享模块状态（WeakMap/Symbol）的包，必须解析到 DSH 安装里的同一模块实例；否则作用域 tag/父链是在另一份模块的私有 WeakMap 里，隔离会失效。profile 的解析层（`dsh-app-boot` 的 profile-resolution）只对在 `peerDependencies` 里声明的包做宿主运行时解析。探针最初没写 `peerDependencies`，导入直接 `ERR_MODULE_NOT_FOUND`；声明后正常。最终包的 `package.json` 需按需声明 `peerDependencies`（例：`@deepseek-ai/dsh-scope`、`@deepseek-ai/dsh-mcp-client`，版本范围 `>=0.4.0-rc.1` 之类能匹配 prerelease 的写法），且不要把自己的副本打进产物。
5. **会话清理**：`sessionController.create` 只返回 sessionId，不暴露 `AgentHandle`；对活跃写入中的会话直接 `workspaceRegistry.deleteSession` 会报 `SessionAlreadyOwnedError`。探针最终用 `ctx.agents.create({ sessionId, meta: { cwd, agentPreset }, setup: ctx => agentPresets.mount(ctx, 'standard') })` 保留 handle，再 `workspace.attachSession`，清理时先 `handle.dispose()` 再 `deleteSession` 成功。M2 若自己创建 Agent 需注意持有 disposer。

## 未验证 / 限制

- 只在 Desktop profile（Web 会话，默认 `standard` preset）验证；ACP/headless、无 preset 的组合没跑。非 preset 的共享路径只用合成 key 验证了机制，没作为产品路径验证。
- 恢复（resume）会话在 `agent/created` 瞬间的解析时序没有单独打点；只验证了插件加载时已有/已挂载会话可解析。
- 空闲释放、`fs.watch` 热重挂、OAuth、真实业务 MCP 服务器、进程级资源占用未在 M0 探测。

## 判定

- 问题 1 **可行**（隔离 host 或直接 `plugin(McpClient, config)`）。
- 问题 3 的 Web preset 共享路径 **不可行** → 按 PLAN 约定退化为**纯 per-agent 挂载**（会话及其每个子代理各一份），其余设计（配置来源、信任、界面、工具）不变。
- 下一步按 PLAN 的 **M1** 执行：先做纯函数的 adapter + 配置解析 + 离线单测，不接宿主运行时。
