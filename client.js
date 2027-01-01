/* Client half: right-sidebar MCP tab + settings page (M3). */
window.__ModuleLoader__.load({
  id: 'dsh-mcp-workspace',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React
    const NS = 'workspaceMcp'
    const API = '/workspace-mcp/api'

    const zh = {
      'tab.title': 'MCP',
      'settings.label': 'MCP 管理',
      'refresh': '刷新',
      'loading': '正在加载…',
      'empty': '当前工作区没有 MCP 服务器声明。可在「MCP 管理」页编辑 .dsh/mcp.json，或在仓库里放兼容配置。',
      'noWorkspace': '未找到当前会话所属的工作区。',
      'noWorkspaces': '没有已知工作区。',
      'noServers': '没有服务器。',
      'approve': '批准',
      'revoke': '撤销批准',
      'enable': '启用',
      'disable': '停用',
      'probe': '测试连接',
      'retry': '重试',
      'probeOk': '连接成功',
      'probeFail': '连接失败',
      'tools': '工具',
      'details': '详情',
      'hideDetails': '收起',
      'source': '来源',
      'transport': '传输',
      'unmapped': '未映射字段',
      'diagnostics': '诊断',
      'agents': '运行实例',
      'envKeys': '环境变量键',
      'headerKeys': '请求头键',
      'approved': '已批准',
      'pendingApproval': '待批准',
      'notApproved': '待批准',
      'save': '保存 .dsh/mcp.json',
      'saved': '已保存',
      'saving': '正在保存…',
      'unsaved': '有未保存改动',
      'nativeLabel': '.dsh/mcp.json（本插件原生，可编辑）',
      'path': '目录',
      'trustMode': '信任模式',
      'mode.prompt': '仓库配置需人工批准',
      'mode.auto': '默认批准（可逐个停用）',
      'status.pending': '待批准',
      'status.connected': '已连接',
      'status.idle': '待挂载',
      'status.starting': '连接中',
      'status.error': '错误',
      'status.disabled': '已停用',
      'status.global': '被全局覆盖',
      'requestFailed': '请求失败：',
      'noSelection': '请选择一个工作区。',
      'workspacesTitle': '工作区',
      'serversTitle': '本工作区的 MCP 服务器',
      'pendingShort': '待批准',
      'editorTitle': '编辑 .dsh/mcp.json（本插件原生配置）',
      'editorHelp': '格式：{ "mcpServers": { "名称": { "transport": "stdio", "command": "命令", "args": ["参数"] } } }；HTTP 服务器用 "transport": "streamable-http" 和 "url"。服务器名只能含字母、数字、_、-。保存后立即生效；默认批准，不想让它跑可在上方点「停用」（若配置了 trust.mode: prompt，则需点「批准」）。',
      'editorExample': '示例：\n{\n  "mcpServers": {\n    "demo": { "transport": "stdio", "command": "npx", "args": ["-y", "some-mcp-server"] }\n  }\n}',
      'fillExample': '填入示例模板',
      'invalidJson': 'JSON 格式不对：',
      'mustBeObject': ' 顶层必须是对象，形如 { "mcpServers": {...} }。',
      'header.title': '打开当前会话的 MCP 管理',
      'header.pending': '{n} 个待批准',
      'header.connected': '{n} 个已连接',
      'header.error': '{n} 个异常',
      'header.empty': '无服务器',
      'header.noWorkspace': '未归属工作区',
      'header.running': '运行',
      'header.abnormal': '异常',
      'header.stopped': '停止',
      'globalsTitle': '全局 MCP（~/.dsh/cordis.patch.yml）',
      'globalsHelp': '按 cwd 能匹配到工作区的条目可单条迁移；工作区已存在同名服务器时只清理全局；含 !!js、凭据、OAuth 或 env/headers 的条目仅展示，需单独处理。',
      'globalTarget': '目标工作区',
      'globalNoWorkspace': '查不到所属工作区，仅显示',
      'globalMigrate': '迁移到此工作区',
      'globalClean': '仅清理全局',
      'globalDuplicate': '工作区已存在同名服务器',
      'globalNeedsManual': '需单独处理',
      'globalNotRemovable': '不在 mist-sdk 受管块，仅显示',
      'globalBlock': 'mist-sdk 受管块',
      'globalMigrated': '已迁移到工作区',
      'globalCleaned': '已清理全局重复项',
      'globalReason.js-expression': '含 !!js 表达式',
      'globalReason.oauth': '含 OAuth',
      'globalReason.credentials': '含凭据引用',
      'globalReason.env': '含 env',
      'globalReason.headers': '含 headers',
      'globalReason.transport': '传输类型不支持',
      'globalsTab': '全局 MCP',
      'noGlobals': '没有全局 MCP。',
      'prevPage': '上一页',
      'nextPage': '下一页',
      'pageInfo': '第 {page} / {pages} 页',
      'workspaceSearchPlaceholder': '搜索工作区（名称 / 路径）',
      'noWorkspaceMatch': '没有匹配的工作区。',
      'header.panelTitle': 'MCP 管理',
      'header.openManager': '全部工作区',
      'header.close': '关闭',
    }
    const en = {
      'tab.title': 'MCP',
      'settings.label': 'MCP',
      'refresh': 'Refresh',
      'loading': 'Loading…',
      'empty': 'No MCP servers are declared for this workspace. Edit .dsh/mcp.json on the MCP management page or add a compatible repo config.',
      'noWorkspace': 'No workspace found for the current session.',
      'noWorkspaces': 'No known workspaces.',
      'noServers': 'No servers.',
      'approve': 'Approve',
      'revoke': 'Revoke',
      'enable': 'Enable',
      'disable': 'Disable',
      'probe': 'Test connection',
      'retry': 'Retry',
      'probeOk': 'Connected',
      'probeFail': 'Connection failed',
      'tools': 'Tools',
      'details': 'Details',
      'hideDetails': 'Hide details',
      'source': 'Source',
      'transport': 'Transport',
      'unmapped': 'Unmapped fields',
      'diagnostics': 'Diagnostics',
      'agents': 'Runtime instances',
      'envKeys': 'Env keys',
      'headerKeys': 'Header keys',
      'approved': 'Approved',
      'notApproved': 'Pending approval',
      'save': 'Save .dsh/mcp.json',
      'saved': 'Saved',
      'saving': 'Saving…',
      'unsaved': 'Unsaved changes',
      'nativeLabel': '.dsh/mcp.json (native, editable)',
      'path': 'Directory',
      'trustMode': 'Trust mode',
      'mode.prompt': 'Repo configs need manual approval',
      'mode.auto': 'Approved by default (disable per server)',
      'status.pending': 'Pending approval',
      'status.connected': 'Connected',
      'status.idle': 'Not mounted',
      'status.starting': 'Connecting',
      'status.error': 'Error',
      'status.disabled': 'Disabled',
      'status.global': 'Overridden by global',
      'requestFailed': 'Request failed: ',
      'noSelection': 'Select a workspace.',
      'workspacesTitle': 'Workspaces',
      'serversTitle': 'MCP servers in this workspace',
      'pendingShort': 'pending',
      'editorTitle': 'Edit .dsh/mcp.json (native config)',
      'editorHelp': 'Shape: { "mcpServers": { "name": { "transport": "stdio", "command": "cmd", "args": ["..."] } } }. For HTTP use "transport": "streamable-http" and "url". Server names allow letters, digits, _ and -. Saved changes apply immediately; approved by default, disable above to stop a server (or Approve when trust.mode is prompt).',
      'editorExample': 'Example:\n{\n  "mcpServers": {\n    "demo": { "transport": "stdio", "command": "npx", "args": ["-y", "some-mcp-server"] }\n  }\n}',
      'fillExample': 'Fill example',
      'invalidJson': 'Invalid JSON: ',
      'mustBeObject': ' Top level must be an object like { "mcpServers": {...} }.',
      'header.title': 'Open MCP management for this session',
      'header.pending': '{n} pending',
      'header.connected': '{n} connected',
      'header.error': '{n} errors',
      'header.empty': 'No servers',
      'header.noWorkspace': 'No workspace',
      'header.running': 'Running',
      'header.abnormal': 'Errors',
      'header.stopped': 'Stopped',
      'globalsTitle': 'Global MCP (~/.dsh/cordis.patch.yml)',
      'globalsHelp': 'Rows whose cwd matches a workspace can be migrated individually; same-named workspace servers are only cleaned from global; rows with !!js, credentials, OAuth or env/headers are display-only and need separate handling.',
      'globalTarget': 'Target workspace',
      'globalNoWorkspace': 'No workspace inferred; display only',
      'globalMigrate': 'Migrate to this workspace',
      'globalClean': 'Clean global entry only',
      'globalDuplicate': 'Same-named server already exists in workspace',
      'globalNeedsManual': 'Handle separately',
      'globalNotRemovable': 'Not in the mist-sdk managed block; display only',
      'globalBlock': 'mist-sdk managed block',
      'globalMigrated': 'Migrated to workspace',
      'globalCleaned': 'Cleaned global duplicate',
      'globalReason.js-expression': 'contains !!js expression',
      'globalReason.oauth': 'contains OAuth',
      'globalReason.credentials': 'contains credential reference',
      'globalReason.env': 'contains env',
      'globalReason.headers': 'contains headers',
      'globalReason.transport': 'unsupported transport',
      'globalsTab': 'Global MCP',
      'noGlobals': 'No global MCP servers.',
      'prevPage': 'Previous',
      'nextPage': 'Next',
      'pageInfo': 'Page {page} / {pages}',
      'workspaceSearchPlaceholder': 'Search workspaces (name / path)',
      'noWorkspaceMatch': 'No matching workspaces.',
      'header.panelTitle': 'MCP',
      'header.openManager': 'All workspaces',
      'header.close': 'Close',
    }

    const text = {
      color: 'var(--dsw-alias-text-primary, inherit)',
      fontSize: '13px',
    }
    const button = {
      border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.35))',
      background: 'transparent',
      color: 'inherit',
      borderRadius: '6px',
      padding: '3px 9px',
      fontSize: '12px',
      cursor: 'pointer',
    }
    const card = {
      border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.25))',
      borderRadius: '8px',
      padding: '10px',
      display: 'flex',
      flexDirection: 'column',
      gap: '6px',
    }
    const mono = { fontFamily: 'var(--dsw-alias-font-mono, ui-monospace, monospace)', fontSize: '12px' }
    const muted = { opacity: 0.7, fontSize: '12px' }
    const EXAMPLE_CONFIG = JSON.stringify({
      mcpServers: {
        demo: {
          transport: 'stdio',
          command: 'npx',
          args: ['-y', 'some-mcp-server'],
          env: { API_KEY: '${API_KEY}' },
        },
      },
    }, null, 2) + '\n'

    async function apiJson(url, init) {
      const response = await fetch(url, {
        ...init,
        headers: {
          accept: 'application/json',
          ...(init?.method === 'POST' ? { 'content-type': 'application/json' } : {}),
        },
      })
      let data
      try { data = await response.json() } catch { data = { ok: false, error: `HTTP ${response.status}` } }
      if (!response.ok || data.ok !== true) {
        const error = new Error(data.error || `HTTP ${response.status}`)
        error.code = data.code
        throw error
      }
      return data
    }

    function Spinner({ size = 12 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true',
        style: { display: 'inline-block', verticalAlign: 'middle', flex: 'none' },
      },
        h('circle', { cx: 12, cy: 12, r: 9, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.25, strokeWidth: 3 }),
        h('path', { d: 'M21 12a9 9 0 0 0-9-9', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' },
          h('animateTransform', { attributeName: 'transform', type: 'rotate', from: '0 12 12', to: '360 12 12', dur: '0.8s', repeatCount: 'indefinite' })))
    }

    function Badge({ tone, children }) {
      const colors = {
        ok: ['var(--dsw-alias-success-bg, rgba(34,160,80,0.14))', 'var(--dsw-alias-success, #1c8a4b)'],
        warn: ['var(--dsw-alias-warning-bg, rgba(220,150,0,0.16))', 'var(--dsw-alias-warning, #a86a00)'],
        bad: ['var(--dsw-alias-error-bg, rgba(220,60,60,0.14))', 'var(--dsw-alias-error, #c0392b)'],
        neutral: ['var(--dsw-alias-bg-secondary, rgba(128,128,128,0.12))', 'var(--dsw-alias-text-secondary, inherit)'],
      }
      const pair = colors[tone] || colors.neutral
      return h('span', { style: { background: pair[0], color: pair[1], borderRadius: '999px', padding: '1px 7px', fontSize: '11px', whiteSpace: 'nowrap' } }, children)
    }

    function statusTone(status) {
      if (status === 'connected') return 'ok'
      if (status === 'pending' || status === 'starting' || status === 'global') return 'warn'
      if (status === 'error') return 'bad'
      return 'neutral'
    }

    function Detail({ server, t }) {
      const diagnostics = server.diagnostics || []
      const rows = [
        [t('source'), `${server.source?.file || ''}${server.source?.key ? ` · ${server.source.key}` : ''}`],
        [t('transport'), server.transport || '—'],
        ['command / url', server.command || server.url || '—'],
        [t('envKeys'), (server.envKeys || []).join(', ') || '—'],
        [t('headerKeys'), (server.headerKeys || []).join(', ') || '—'],
        [t('agents'), (server.agents || []).map((agent) => `${agent.agentId.slice(0, 12)}: ${agent.state}${agent.error ? ` (${agent.error})` : ''}`).join(' | ') || '—'],
      ]
      return h('div', { style: { ...card, background: 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.06))' } },
        rows.map(([label, value]) => h('div', { key: label, style: { display: 'flex', gap: '8px' } },
          h('span', { style: { ...muted, minWidth: '96px' } }, label),
          h('span', { style: { ...mono, wordBreak: 'break-all' } }, String(value)))),
        diagnostics.length > 0 && h('div', null,
          h('div', { style: muted }, t('diagnostics')),
          diagnostics.map((item, index) => h('div', { key: index, style: { ...mono, color: item.severity === 'error' ? 'var(--dsw-alias-error, #c0392b)' : 'inherit' } }, `${item.severity}: ${item.code}${item.field ? ` (${item.field})` : ''} — ${item.message}`))),
        (server.unmapped || []).length > 0 && h('div', null,
          h('div', { style: muted }, t('unmapped')),
          h('div', { style: mono }, server.unmapped.map((item) => item.field).join(', '))),
      )
    }

    function ServerRow({ server, workspaceId, mode, t, onAction, busy }) {
      const [open, setOpen] = useState(false)
      const isBusy = busy === server.name
      const canApprove = server.status === 'pending' && server.mountable
      const canRevoke = mode !== 'auto' && server.approved
      const canProbe = server.mountable && server.approved && server.enabled !== false && server.status !== 'disabled' && server.status !== 'global'
      const canRetry = server.mountable && server.approved && (server.status === 'error' || server.status === 'starting' || server.status === 'idle')
      const showSpinner = isBusy || server.status === 'starting'
      return h('div', { style: card },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('span', { style: { ...mono, fontWeight: 600 } }, server.name),
          h(Badge, { tone: statusTone(server.status) },
            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } },
              showSpinner && h(Spinner, { size: 10 }),
              t(`status.${server.status}`))),
          h('span', { style: { flex: 1 } }),
          canApprove && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'approve', workspaceId, name: server.name }) }, t('approve')),
          canRevoke && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'revoke', workspaceId, name: server.name }) }, t('revoke')),
          canProbe && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'probe', workspaceId, name: server.name }) }, t('probe')),
          canRetry && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'retry', workspaceId, name: server.name }) }, t('retry')),
          (server.editable || server.configEnabled !== false || server.userDisabled === true) && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'setEnabled', workspaceId, name: server.name, enabled: !server.enabled }) }, server.enabled ? t('disable') : t('enable')),
          h('button', { style: button, onClick: () => setOpen(!open) }, open ? t('hideDetails') : t('details')),
        ),
        h('div', { style: muted }, `${server.source?.file || ''} · ${server.transport || '—'}${server.command ? ` · ${server.command}` : ''}${server.url ? ` · ${server.url}` : ''}`),
        open && h(Detail, { server, t }),
      )
    }

    function GlobalMcpRow({ entry, t, busy, onMigrate }) {
      const isBusy = busy === entry.id
      const reasons = entry.unsupported || []
      return h('div', { style: { ...card, background: 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.05))' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('span', { style: { ...mono, fontWeight: 600 } }, entry.name),
          h(Badge, { tone: 'neutral' }, entry.transport || '—'),
          reasons.length > 0 && h(Badge, { tone: 'warn' }, t('globalNeedsManual')),
          entry.duplicate && reasons.length === 0 && h(Badge, { tone: 'neutral' }, t('globalDuplicate')),
          !entry.removable && reasons.length === 0 && h(Badge, { tone: 'neutral' }, t('globalNotRemovable')),
          h('span', { style: { flex: 1 } }),
          entry.canMigrate && h('button', { style: button, disabled: isBusy, onClick: () => onMigrate(entry.id) },
            isBusy ? h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } }, h(Spinner, { size: 10 }), t('globalMigrate')) : t('globalMigrate')),
          entry.canCleanGlobal && h('button', { style: button, disabled: isBusy, onClick: () => onMigrate(entry.id) },
            isBusy ? h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } }, h(Spinner, { size: 10 }), t('globalClean')) : t('globalClean'))),
        h('div', { style: muted }, `${t('source')}: ${entry.source?.file || ''}${entry.source?.managedBlock ? ` · ${t('globalBlock')}` : ''}${entry.command ? ` · ${entry.command}` : ''}${entry.url ? ` · ${entry.url}` : ''}`),
        entry.workspaceTitle ? h('div', { style: muted }, `${t('globalTarget')}: ${entry.workspaceTitle} (${entry.workspaceRoot || ''})`) : h('div', { style: muted }, t('globalNoWorkspace')),
        entry.duplicate && h('div', { style: muted }, `${t('globalDuplicate')}: ${entry.duplicate.source || ''}`),
        reasons.length > 0 && h('div', { style: { ...muted, color: 'var(--dsw-alias-warning, #a86a00)' } }, reasons.map((code) => t(`globalReason.${code}`)).join(' · ')),
      )
    }

    function McpSettingsPage({ t }) {
      const [data, setData] = useState(null)
      const [selectedId, setSelectedId] = useState('')
      const [drafts, setDrafts] = useState({})
      const [dirty, setDirty] = useState({})
      const [errors, setErrors] = useState({})
      const [messages, setMessages] = useState({})
      const [probes, setProbes] = useState({})
      const [loading, setLoading] = useState(true)
      const [saving, setSaving] = useState('')
      const [busy, setBusy] = useState('')
      const [globals, setGlobals] = useState([])
      const [globalDiagnostics, setGlobalDiagnostics] = useState([])
      const [globalBusy, setGlobalBusy] = useState('')
      const [globalNotice, setGlobalNotice] = useState('')
      const [globalError, setGlobalError] = useState('')
      const [tab, setTab] = useState('workspaces')
      const [globalPage, setGlobalPage] = useState(1)
      const [workspaceQuery, setWorkspaceQuery] = useState('')
      const dirtyRef = useRef({})

      const load = useCallback(async () => {
        setLoading(true)
        try {
          const [result, globalResult] = await Promise.all([
            apiJson(`${API}?all=1`),
            apiJson(`${API}?globals=1`),
          ])
          setData(result)
          setGlobals(globalResult.globals || [])
          setGlobalDiagnostics(globalResult.diagnostics || [])
          setDrafts((current) => {
            const next = {}
            for (const workspace of result.workspaces || []) {
              const id = workspace.workspace.id
              next[id] = dirtyRef.current[id] ? (current[id] ?? workspace.nativeContent ?? '') : (workspace.nativeContent || '')
            }
            return next
          })
          setErrors((current) => ({ ...current, _global: '' }))
          setSelectedId((current) => {
            const ids = (result.workspaces || []).map((workspace) => workspace.workspace.id)
            return ids.includes(current) ? current : (ids[0] || '')
          })
        } catch (failure) {
          setErrors((current) => ({ ...current, _global: t('requestFailed') + failure.message }))
        } finally {
          setLoading(false)
        }
      }, [t])

      useEffect(() => { void load() }, [load])

      const applyWorkspaceResult = useCallback((result, workspaceId) => {
        setData((current) => {
          if (!current) return current
          const updated = {
            workspace: result.workspace,
            servers: result.servers || [],
            diagnostics: result.diagnostics || [],
            nativeContent: result.nativeContent || '',
          }
          return {
            ...current,
            mode: result.mode || current.mode,
            workspaces: (current.workspaces || []).map((workspace) => workspace.workspace.id === workspaceId ? updated : workspace),
          }
        })
      }, [])

      const act = useCallback(async (payload) => {
        const workspaceId = payload.workspaceId
        setBusy(payload.name)
        try {
          const result = await apiJson(API, { method: 'POST', body: JSON.stringify(payload) })
          applyWorkspaceResult(result, workspaceId)
          if (payload.action === 'setEnabled') {
            setDrafts((current) => dirtyRef.current[workspaceId] ? current : { ...current, [workspaceId]: result.nativeContent || '' })
          }
          setProbes((current) => ({ ...current, [workspaceId]: result.probe || null }))
          setErrors((current) => ({ ...current, [workspaceId]: '' }))
          setMessages((current) => ({ ...current, [workspaceId]: '' }))
        } catch (failure) {
          setErrors((current) => ({ ...current, [workspaceId]: t('requestFailed') + failure.message }))
        } finally {
          setBusy('')
        }
      }, [t, applyWorkspaceResult])

      async function save(workspaceId) {
        const raw = drafts[workspaceId] ?? ''
        let parsed
        try {
          parsed = JSON.parse(raw.trim() === '' ? '{}' : raw)
        } catch (failure) {
          setErrors((current) => ({ ...current, [workspaceId]: t('invalidJson') + failure.message }))
          setMessages((current) => ({ ...current, [workspaceId]: '' }))
          return
        }
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setErrors((current) => ({ ...current, [workspaceId]: t('invalidJson') + t('mustBeObject') }))
          setMessages((current) => ({ ...current, [workspaceId]: '' }))
          return
        }
        setSaving(workspaceId)
        setMessages((current) => ({ ...current, [workspaceId]: t('saving') }))
        try {
          const result = await apiJson(API, {
            method: 'POST',
            body: JSON.stringify({ action: 'writeNative', workspaceId, content: raw }),
          })
          applyWorkspaceResult(result, workspaceId)
          setDrafts((current) => ({ ...current, [workspaceId]: result.nativeContent || '' }))
          dirtyRef.current[workspaceId] = false
          setDirty((current) => ({ ...current, [workspaceId]: false }))
          setErrors((current) => ({ ...current, [workspaceId]: '' }))
          setMessages((current) => ({ ...current, [workspaceId]: t('saved') }))
          setProbes((current) => ({ ...current, [workspaceId]: null }))
        } catch (failure) {
          setErrors((current) => ({ ...current, [workspaceId]: t('requestFailed') + failure.message }))
          setMessages((current) => ({ ...current, [workspaceId]: '' }))
        } finally {
          setSaving('')
        }
      }

      async function migrateGlobal(id) {
        setGlobalBusy(id)
        setGlobalError('')
        setGlobalNotice('')
        try {
          const result = await apiJson(API, { method: 'POST', body: JSON.stringify({ action: 'migrateGlobal', id }) })
          setGlobalNotice(result.cleaned ? t('globalCleaned') : t('globalMigrated'))
          await load()
        } catch (failure) {
          setGlobalError(t('requestFailed') + failure.message)
        } finally {
          setGlobalBusy('')
        }
      }

      const workspaces = data?.workspaces || []
      const normalizedQuery = workspaceQuery.trim().toLowerCase()
      const visibleWorkspaces = normalizedQuery === '' ? workspaces : workspaces.filter((workspace) => {
        const info = workspace.workspace
        return `${info.title || ''}\n${info.id || ''}\n${info.rootDir || ''}`.toLowerCase().includes(normalizedQuery)
      })
      useEffect(() => {
        if (visibleWorkspaces.length === 0) return
        if (visibleWorkspaces.some((workspace) => workspace.workspace.id === selectedId)) return
        setSelectedId(visibleWorkspaces[0].workspace.id)
      }, [workspaces, workspaceQuery, selectedId])
      const selected = visibleWorkspaces.find((workspace) => workspace.workspace.id === selectedId) || null
      const selectedServers = selected?.servers || []
      const selectedDiagnostics = selected?.diagnostics || []
      const probe = probes[selectedId]
      const globalPageSize = 8
      const globalPages = Math.max(1, Math.ceil(globals.length / globalPageSize))
      const currentGlobalPage = Math.min(globalPage, globalPages)
      const visibleGlobals = globals.slice((currentGlobalPage - 1) * globalPageSize, currentGlobalPage * globalPageSize)

      return h('div', { style: { ...text, display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontWeight: 600 } }, t('settings.label')),
            data && h('div', { style: muted }, `${t('trustMode')}: ${t(`mode.${data.mode}`)}`)),
          h('button', { style: button, disabled: loading, onClick: () => { void load() } }, t('refresh'))),
        errors._global && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, errors._global),
        h('div', { style: { display: 'flex', gap: '6px', borderBottom: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.25))', paddingBottom: '4px' } },
          h('button', {
            type: 'button', onClick: () => setTab('workspaces'),
            style: {
              ...button,
              borderColor: tab === 'workspaces' ? 'var(--dsw-alias-brand-primary, var(--dsw-alias-accent-primary, rgba(90,140,255,0.8)))' : 'transparent',
              background: tab === 'workspaces' ? 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.12))' : 'transparent',
              fontWeight: tab === 'workspaces' ? 600 : 400,
            },
          }, `${t('workspacesTitle')} ${workspaces.length}`),
          h('button', {
            type: 'button', onClick: () => setTab('globals'),
            style: {
              ...button,
              borderColor: tab === 'globals' ? 'var(--dsw-alias-brand-primary, var(--dsw-alias-accent-primary, rgba(90,140,255,0.8)))' : 'transparent',
              background: tab === 'globals' ? 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.12))' : 'transparent',
              fontWeight: tab === 'globals' ? 600 : 400,
            },
          }, `${t('globalsTab')} ${globals.length}`)),
        tab === 'globals' && h('div', { style: { ...card, padding: '12px', gap: '8px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('div', { style: { flex: 1, fontWeight: 600 } }, t('globalsTitle')),
            globalNotice && h('span', { style: muted }, globalNotice)),
          h('div', { style: muted }, t('globalsHelp')),
          globalError !== '' && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, globalError),
          globalDiagnostics.map((item, index) => h('div', { key: `global-diagnostic-${index}`, style: { color: item.severity === 'error' ? 'var(--dsw-alias-error, #c0392b)' : 'var(--dsw-alias-text-secondary, inherit)', fontSize: '12px' } }, `${item.severity}: ${item.code} — ${item.message}`)),
          globals.length === 0 && h('div', { style: muted }, t('noGlobals')),
          visibleGlobals.map((entry) => h(GlobalMcpRow, { key: entry.id || entry.name, entry, t, busy: globalBusy, onMigrate: migrateGlobal })),
          globals.length > globalPageSize && h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end', paddingTop: '4px' } },
            h('button', { style: button, disabled: currentGlobalPage <= 1, onClick: () => setGlobalPage(currentGlobalPage - 1) }, t('prevPage')),
            h('span', { style: muted }, t('pageInfo').replace('{page}', String(currentGlobalPage)).replace('{pages}', String(globalPages))),
            h('button', { style: button, disabled: currentGlobalPage >= globalPages, onClick: () => setGlobalPage(currentGlobalPage + 1) }, t('nextPage')))),
        tab === 'workspaces' && data === null && loading && h('div', { style: muted }, t('loading')),
        tab === 'workspaces' && data !== null && workspaces.length === 0 && h('div', { style: muted }, t('noWorkspaces')),
        tab === 'workspaces' && workspaces.length > 0 && h('div', { style: { display: 'flex', gap: '16px', alignItems: 'flex-start', flexWrap: 'wrap' } },
          h('aside', { style: { flex: '0 0 240px', minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: 'calc(100vh - 140px)', overflowY: 'auto', paddingRight: '4px' } },
            h('div', { style: { ...muted, padding: '0 2px' } }, t('workspacesTitle')),
            h('input', {
              type: 'search',
              value: workspaceQuery,
              placeholder: t('workspaceSearchPlaceholder'),
              'aria-label': t('workspaceSearchPlaceholder'),
              onChange: (event) => setWorkspaceQuery(event.target.value),
              style: {
                ...mono, width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: '6px',
                border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.35))',
                background: 'var(--dsw-alias-bg-secondary, transparent)', color: 'inherit',
              },
            }),
            visibleWorkspaces.length === 0 && h('div', { style: { ...muted, padding: '4px 2px' } }, t('noWorkspaceMatch')),
            visibleWorkspaces.map((workspace) => {
              const id = workspace.workspace.id
              const servers = workspace.servers || []
              const pending = servers.filter((server) => server.status === 'pending').length
              const connected = servers.filter((server) => server.status === 'connected').length
              const active = id === selectedId
              return h('button', {
                key: id,
                type: 'button',
                onClick: () => setSelectedId(id),
                style: {
                  ...button,
                  textAlign: 'left',
                  padding: '8px 10px',
                  display: 'flex', flexDirection: 'column', gap: '2px',
                  borderColor: active ? 'var(--dsw-alias-brand-primary, var(--dsw-alias-accent-primary, rgba(90,140,255,0.8)))' : 'var(--dsw-alias-border-primary, rgba(128,128,128,0.25))',
                  background: active ? 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.12))' : 'transparent',
                },
              },
                h('div', { style: { fontWeight: active ? 600 : 500 } }, workspace.workspace.title || id),
                h('div', { style: { ...muted, wordBreak: 'break-all' } }, workspace.workspace.rootDir || ''),
                h('div', { style: muted }, `${servers.length} · ${t('status.connected')} ${connected}${pending > 0 ? ` · ${t('pendingShort')} ${pending}` : ''}`))
            })),
          h('div', { style: { flex: '1 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' } },
            !selected && h('div', { style: muted }, t('noSelection')),
            selected && h('div', { style: { ...card, padding: '14px', gap: '10px' } },
              h('div', null,
                h('div', { style: { fontWeight: 600, fontSize: '15px' } }, selected.workspace.title || selected.workspace.id),
                h('div', { style: { ...muted, ...mono, wordBreak: 'break-all' } }, selected.workspace.rootDir || '')),
              selectedDiagnostics.map((item, index) => h('div', { key: `diagnostic-${index}`, style: { color: item.severity === 'error' ? 'var(--dsw-alias-error, #c0392b)' : 'var(--dsw-alias-text-secondary, inherit)', fontSize: '12px' } }, `${item.severity}: ${item.code} — ${item.message}`)),
              h('div', { style: { fontWeight: 600 } }, t('serversTitle')),
              selectedServers.length === 0 && h('div', { style: muted }, t('noServers')),
              selectedServers.map((server) => h(ServerRow, {
                key: server.name,
                server,
                workspaceId: selectedId,
                mode: data.mode,
                t,
                busy,
                onAction: act,
              })),
              probe && h('div', {
                style: {
                  ...card,
                  background: 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.06))',
                  color: probe.ok ? 'var(--dsw-alias-success, #1c8a4b)' : 'var(--dsw-alias-error, #c0392b)',
                  fontSize: '12px',
                },
              }, probe.ok
                ? `${probe.name}: ${t('probeOk')} · ${t('tools')}: ${(probe.toolNames || []).join(', ') || '—'} · ${probe.durationMs}ms`
                : `${probe.name}: ${t('probeFail')} · ${probe.message}`),
              errors[selectedId] && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, errors[selectedId]),
              h('div', { style: { borderTop: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.25))', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' } },
                h('div', { style: { fontWeight: 600 } }, t('editorTitle')),
                h('div', { style: muted }, t('editorHelp')),
                h('pre', { style: { ...mono, ...muted, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, t('editorExample')),
                h('div', null,
                  h('button', {
                    style: button,
                    disabled: saving === selectedId,
                    onClick: () => {
                      dirtyRef.current[selectedId] = true
                      setDirty((current) => ({ ...current, [selectedId]: true }))
                      setDrafts((current) => ({ ...current, [selectedId]: EXAMPLE_CONFIG }))
                      setMessages((current) => ({ ...current, [selectedId]: '' }))
                      setErrors((current) => ({ ...current, [selectedId]: '' }))
                    },
                  }, t('fillExample'))),
                h('textarea', {
                  value: drafts[selectedId] ?? '',
                  placeholder: EXAMPLE_CONFIG,
                  spellCheck: false,
                  onChange: (event) => {
                    const value = event.target.value
                    dirtyRef.current[selectedId] = true
                    setDirty((current) => ({ ...current, [selectedId]: true }))
                    setDrafts((current) => ({ ...current, [selectedId]: value }))
                    setMessages((current) => ({ ...current, [selectedId]: '' }))
                  },
                  rows: 10,
                  style: { ...mono, width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '8px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.35))', background: 'var(--dsw-alias-bg-secondary, transparent)', color: 'inherit' },
                }),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                  h('button', { style: button, disabled: saving === selectedId, onClick: () => { void save(selectedId) } }, saving === selectedId ? t('saving') : t('save')),
                  dirty[selectedId] && h('span', { style: muted }, t('unsaved')),
                  messages[selectedId] && h('span', { style: muted }, messages[selectedId])),
              ),
            )),
        ),
      )
    }

    function McpNavIcon({ size = 16, active = false } = {}) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: active ? 1.9 : 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', { d: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4' }),
      )
    }

    /** 左侧「插件」下的独立 MCP 管理页；main 槽没有自己的滚动容器，页面自己撑满并滚动。 */
    function McpPanelPage({ t }) {
      return h('section', {
        'aria-label': t('settings.label'),
        style: {
          display: 'flex', flexDirection: 'column', width: '100%', height: '100%',
          minWidth: 0, minHeight: 0, overflow: 'hidden', boxSizing: 'border-box',
        },
      },
        h('div', { style: { flex: '1 1 auto', minHeight: 0, overflow: 'auto' } },
          h('div', { style: { maxWidth: '960px', margin: '0 auto', padding: '24px 24px 40px', boxSizing: 'border-box' } },
            h(McpSettingsPage, { t }))))
    }

    /** 会话顶部的 MCP 入口：显示当前会话工作区的状态，点击展开该会话的 MCP 管理面板（服务器列表与批准等操作）。 */
    function McpHeaderButton({ sessionId, t, openManager }) {
      const [summary, setSummary] = useState(null)
      const [open, setOpen] = useState(false)
      const [anchor, setAnchor] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [probe, setProbe] = useState(null)
      const rootRef = useRef(null)
      const buttonRef = useRef(null)

      const load = useCallback(async () => {
        try {
          const result = await apiJson(`${API}?sessionId=${encodeURIComponent(sessionId)}`)
          setSummary(result)
          setError('')
        } catch (failure) {
          setError(t('requestFailed') + failure.message)
        }
      }, [sessionId, t])

      useEffect(() => {
        void load()
        const timer = setInterval(() => { void load() }, 5000)
        return () => clearInterval(timer)
      }, [load])

      const place = useCallback(() => {
        const element = buttonRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        setAnchor({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right) })
      }, [])

      useEffect(() => {
        if (!open) return
        const onDown = (event) => {
          const root = rootRef.current
          if (root === null) return
          if (root.contains(event.target)) return
          // 浮层是 fixed 定位，检查面板自身（anchor 由组件渲染，class 标记）
          if (event.target.closest?.('[data-workspace-mcp-popover]') !== null) return
          setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        const onResize = () => { place() }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('resize', onResize)
        }
      }, [open, place])

      const act = useCallback(async (payload) => {
        setBusy(payload.name)
        try {
          const result = await apiJson(API, { method: 'POST', body: JSON.stringify(payload) })
          setSummary({ ...result })
          setProbe(result.probe || null)
          setError('')
        } catch (failure) {
          setError(t('requestFailed') + failure.message)
        } finally {
          setBusy('')
        }
      }, [t])

      const servers = summary?.servers || []
      const pending = servers.filter((server) => server.status === 'pending').length
      const errors = servers.filter((server) => server.status === 'error').length
      const connected = servers.filter((server) => server.status === 'connected').length
      const starting = servers.filter((server) => server.status === 'starting').length
      const running = connected + starting
      const stopped = servers.filter((server) => server.status === 'disabled').length
      const idle = servers.filter((server) => server.status === 'idle').length
      let detail = summary === null ? '…' : t('header.empty')
      let dot = 'var(--dsw-alias-text-tertiary, rgba(128,128,128,0.6))'
      if (summary?.workspace === null) detail = t('header.noWorkspace')
      else if (servers.length > 0) {
        const parts = []
        if (running > 0) parts.push(`${t('header.running')} ${running}`)
        if (errors > 0) parts.push(`${t('header.abnormal')} ${errors}`)
        if (stopped > 0) parts.push(`${t('header.stopped')} ${stopped}`)
        if (pending > 0) parts.push(`${t('status.pending')} ${pending}`)
        if (idle > 0) parts.push(`${t('status.idle')} ${idle}`)
        detail = parts.length > 0 ? parts.join(' · ') : t('header.empty')
        dot = errors > 0 ? 'var(--dsw-alias-error, #c0392b)' : running > 0 ? 'var(--dsw-alias-success, #1c8a4b)' : 'var(--dsw-alias-text-tertiary, rgba(128,128,128,0.6))'
      }
      const counters = servers.length > 0 ? ([
        { key: 'running', color: 'var(--dsw-alias-success, #1c8a4b)', value: running },
        { key: 'error', color: 'var(--dsw-alias-error, #c0392b)', value: errors },
        { key: 'stopped', color: 'var(--dsw-alias-text-tertiary, rgba(128,128,128,0.75))', value: stopped },
        ...(pending > 0 ? [{ key: 'pending', color: 'var(--dsw-alias-warning, #a86a00)', value: pending }] : []),
        ...(idle > 0 ? [{ key: 'idle', color: 'var(--dsw-alias-text-tertiary, rgba(128,128,128,0.5))', value: idle }] : []),
      ]).filter((item) => item.value > 0) : []

      return h('span', { ref: rootRef, style: { position: 'relative', display: 'inline-flex' } },
        h('button', {
          ref: buttonRef,
          type: 'button',
          title: `${t('header.title')} · ${detail}`,
          'aria-label': `${t('tab.title')} ${detail}`,
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          onClick: () => {
            if (open) { setOpen(false); return }
            place()
            setOpen(true)
          },
          style: {
            ...button,
            padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap',
            borderColor: errors > 0 ? 'var(--dsw-alias-error, #c0392b)' : pending > 0 ? 'var(--dsw-alias-warning, #a86a00)' : 'var(--dsw-alias-border-primary, rgba(128,128,128,0.35))',
          },
        },
          h('span', { style: { fontWeight: 600 } }, t('tab.title')),
          counters.length === 0 && h('span', { style: { width: '6px', height: '6px', borderRadius: '50%', background: dot, display: 'inline-block', flex: 'none' } }),
          counters.map((item) => h('span', {
            key: item.key,
            title: item.key === 'running' ? `${t('header.running')} ${item.value}` : item.key === 'error' ? `${t('header.abnormal')} ${item.value}` : item.key === 'stopped' ? `${t('header.stopped')} ${item.value}` : `${t(`status.${item.key}`)} ${item.value}`,
            style: { display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px' },
          },
            h('span', { style: { width: '6px', height: '6px', borderRadius: '50%', background: item.color, display: 'inline-block', flex: 'none' } }),
            String(item.value)))),
        open && anchor !== null && h('div', {
          'data-workspace-mcp-popover': 'true',
          role: 'dialog',
          'aria-label': t('header.panelTitle'),
          style: {
            ...text,
            position: 'fixed', top: `${anchor.top}px`, right: `${anchor.right}px`, zIndex: 2147483000,
            width: 'min(460px, calc(100vw - 24px))', maxHeight: 'min(70vh, 620px)', overflowY: 'auto',
            boxSizing: 'border-box', padding: '12px', borderRadius: '10px',
            border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.35))',
            background: 'var(--dsw-alias-bg-primary, #1b1d22)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
            display: 'flex', flexDirection: 'column', gap: '8px',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('div', { style: { flex: 1, fontWeight: 600 } }, t('header.panelTitle')),
            h('button', { style: button, onClick: () => { setOpen(false); openManager() } }, t('header.openManager')),
            h('button', { style: button, 'aria-label': t('header.close'), onClick: () => setOpen(false) }, '×')),
          summary?.workspace && h('div', { style: { ...muted, wordBreak: 'break-all' } }, `${summary.workspace.title || summary.workspace.id} · ${summary.workspace.rootDir || ''}`),
          summary && h('div', { style: muted }, `${t('trustMode')}: ${t(`mode.${summary.mode}`)}`),
          summary && servers.length > 0 && h('div', { style: muted }, detail),
          error !== '' && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, error),
          probe && h('div', {
            style: {
              ...muted,
              color: probe.ok ? 'var(--dsw-alias-success, #1c8a4b)' : 'var(--dsw-alias-error, #c0392b)',
            },
          }, probe.ok
            ? `${probe.name}: ${t('probeOk')} · ${t('tools')}: ${(probe.toolNames || []).join(', ') || '—'} · ${probe.durationMs}ms`
            : `${probe.name}: ${t('probeFail')} · ${probe.message}`),
          summary === null && h('div', { style: muted }, t('loading')),
          summary !== null && summary.workspace === null && h('div', { style: muted }, t('noWorkspace')),
          summary !== null && summary.workspace !== null && servers.length === 0 && h('div', { style: muted }, t('empty')),
          servers.map((server) => h(ServerRow, {
            key: server.name,
            server,
            workspaceId: summary.workspace?.id,
            mode: summary.mode,
            t,
            busy,
            onAction: act,
          })),
        ))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en }), 'workspace-mcp: locale')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'workspace-mcp',
          order: 5,
          label: () => t('settings.label'),
          locale: NS,
          inject: () => ({
            t,
            openManager: () => {
              const layout = ctx.get?.('layout')
              if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel('workspace-mcp')
            },
          }),
        }, McpHeaderButton))
        // 左侧边栏「插件」下面的独立入口，id 与 main 面板 key 相同；order 0.8 排在插件市场（order 1）上面。
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'workspace-mcp',
          order: 0.8,
          label: () => t('settings.label'),
          locale: NS,
        }, McpNavIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'workspace-mcp',
          locale: NS,
          inject: () => ({ t }),
        }, McpPanelPage))
      },
    }
  },
})
