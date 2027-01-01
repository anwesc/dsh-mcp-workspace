# 安装与使用（点选为主）

目标宿主：DeepSeek Harness 0.4.0-rc.2（Desktop profile `desktop`）。

## 安装

1. 打开 DeepSeek Harness 主界面。
2. 左侧点 **Plugins**（插件）。
3. 点 **Add plugin**（添加插件），选择本地目录 `D:\01_Code\github\dsh-mcp-workspace`（仓库根目录，含 `package.json`）。
4. 安装完成后确认插件 **dsh-mcp-workspace** 处于启用状态；如提示需要刷新页面，按提示刷新。

> 插件会从 DSH 安装里解析 `@deepseek-ai/dsh-mcp-client`、`@deepseek-ai/dsh-scope` 等宿主包；仓库里不要自己装这些 peer 的副本（本仓库的 `pnpm-workspace.yaml` 已设 `autoInstallPeers: false`）。

卸载：在 **Plugins** 里找到 dsh-mcp-workspace → 停用/移除。

## 配置一个工作区

在目标工作区根目录建 `.dsh/mcp.json`（也可直接在左侧边栏「MCP 管理」页里改）：

```json
{
  "mcpServers": {
    "github": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "${GITHUB_TOKEN}" }
    },
    "docs": {
      "transport": "streamable-http",
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer ${DOCS_TOKEN}" }
    }
  }
}
```

- 兼容只读读取：`.mcp.json`（Claude Code）、`.cursor/mcp.json`、`.vscode/mcp.json`、`.codex/config.toml`；同名按 低→高 覆盖，`.dsh/mcp.json` 最高。
- `${VAR}` 顺序：项目 `.dsh/.env` → 项目 `.env` → 进程环境 → `$DSH_HOME/.credentials.yaml` 的 `refs`；缺失变量该条报错不挂载。
- `${input:NAME}` 取插件配置的 `inputs`；`${credential:REF}` 原样交给 mcp-client（`expandTemplates` 自动打开）。
- 只支持 stdio 与 streamable-http；sse/ws 会标"不支持传输"；环境变量/请求头/未映射字段会显示在详情里（不展示值）。

## 批准与使用

1. 打开一个在该工作区里的会话。
2. 会话顶部右侧的 **MCP** 按钮只显示非零的计数点：绿色=运行（已连接/连接中）、红色=异常、灰色=停止（已停用）；全为 0 或没有服务器时只显示一个状态点。点击后顶部浮层显示当前会话工作区的 MCP 服务器及计数文字：停用/启用、测试连接、重试、详情（在 `trust.mode: prompt` 下还有批准/撤销批准）；浮层里的「全部工作区」打开左侧「MCP 管理」页。
3. 默认批准（`trust.mode: auto`）：可挂载的服务器会自动启动并挂载。不想让它跑，就在浮层或管理页点 **停用**（立即卸载）；点 **启用** 恢复。`.dsh/mcp.json` 的停用写回 `enabled`，其他来源的停用存到 `$DSH_HOME/dsh-mcp-workspace/disabled.json`，不改只读源文件。
4. 已启用且已批准后可点 **测试连接**（一次性 probe）、**重试**（重新挂载）、**停用/启用**；点 **详情** 看诊断、未映射字段、环境变量键名与运行实例状态。若改成 `trust.mode: prompt`，则需先点 **批准**（绑定当前定义指纹），撤销批准后回到待批准。
5. 左侧边栏：**MCP 管理**（「插件」下面、插件市场上面，order 0.9）。左侧选工作区，右侧看该工作区的服务器（批准/撤销批准/测试连接/重试/停用启用）、诊断与 `.dsh/mcp.json` 编辑器（有格式说明、示例和「填入示例模板」按钮）。
   工作区页签带搜索框，可按工作区名称、目录或路径实时过滤；当前选中项被过滤掉时自动切到第一个匹配项。

信任模式默认 `auto`（默认批准，可逐个停用）。要改回人工批准，可在插件配置里加：

```yaml
trust:
  mode: prompt
```

## 全局 MCP 迁移

左侧「MCP 管理」页顶部有「工作区」和「全局 MCP」两个页签；全局页签列出 `~/.dsh/cordis.patch.yml` 里的全局 `@deepseek-ai/dsh-mcp-client` 行，每页 8 条并带上一页/下一页：

- 根据全局条目的 `cwd` 自动匹配已注册工作区；匹配到才能单条 **迁移到此工作区**（写入 `<工作区>/.dsh/mcp.json`，并从 `~/.dsh/cordis.patch.yml` 的 mist-sdk 受管块移除该行）。
- 目标工作区已存在同名服务器（例如 `.mcp.json` 里已有同名项）时，只显示 **仅清理全局**，不覆盖工作区配置。
- 带 `!!js`、凭据引用、OAuth、`env`/`headers` 的条目，以及不在 mist-sdk 受管块里的行，只展示并标记「需单独处理」，不会自动修改。
- 没有匹配到工作区的条目只展示，不提供迁移按钮。

## 只读状态工具

模型/子代理可调用只读工具 `workspace_mcp_status`，返回当前工作区的服务器、批准/挂载状态、诊断与未映射字段；它不能批准、写配置、启动进程或测试连接。批准和写配置只能在界面里由人操作。

## 已知边界

- 每个会话及每个子代理各挂一份 MCP 实例（Web preset 会话不能按工作区共享）。
- 新建会话在第一条消息前若挂载尚未完成，第一步可能看不到该工作区的 MCP 工具（约几十毫秒级竞态）。
- 交互式 OAuth 授权 UI 尚未提供；只透传 `oauth` 配置，需要凭据提供方已保存有效授权。
- 详细需求/设计/测试记录见 `docs/PLAN.md` 与各里程碑文档。
