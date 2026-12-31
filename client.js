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
      'guide.title': 'MCP',
      'guide.description': '当前工作区的 MCP 服务器与批准状态',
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
      'mode.auto': '自动批准（auto）',
      'status.pending': '待批准',
      'status.connected': '已连接',
      'status.idle': '已批准（未挂载）',
      'status.starting': '连接中',
      'status.error': '错误',
      'status.disabled': '已停用',
      'status.global': '被全局覆盖',
      'requestFailed': '请求失败：',
      'noSelection': '请选择一个工作区。',
    }
    const en = {
      'tab.title': 'MCP',
      'guide.title': 'MCP',
      'guide.description': 'MCP servers and approval state for the current workspace',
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
      'mode.auto': 'Auto approve (auto)',
      'status.pending': 'Pending approval',
      'status.connected': 'Connected',
      'status.idle': 'Approved (not mounted)',
      'status.starting': 'Connecting',
      'status.error': 'Error',
      'status.disabled': 'Disabled',
      'status.global': 'Overridden by global',
      'requestFailed': 'Request failed: ',
      'noSelection': 'Select a workspace.',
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
      if (status === 'pending' || status === 'starting' || status === 'idle' || status === 'global') return 'warn'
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
      const canProbe = server.mountable && server.approved && server.status !== 'global'
      const canRetry = server.mountable && server.approved && (server.status === 'error' || server.status === 'starting' || server.status === 'idle')
      return h('div', { style: card },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('span', { style: { ...mono, fontWeight: 600 } }, server.name),
          h(Badge, { tone: statusTone(server.status) }, t(`status.${server.status}`)),
          server.approved && h(Badge, { tone: 'ok' }, t('approved')),
          h('span', { style: { flex: 1 } }),
          canApprove && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'approve', workspaceId, name: server.name }) }, t('approve')),
          canRevoke && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'revoke', workspaceId, name: server.name }) }, t('revoke')),
          canProbe && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'probe', workspaceId, name: server.name }) }, t('probe')),
          canRetry && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'retry', workspaceId, name: server.name }) }, t('retry')),
          server.editable && h('button', { style: button, disabled: isBusy, onClick: () => onAction({ action: 'setEnabled', workspaceId, name: server.name, enabled: !server.enabled }) }, server.enabled ? t('disable') : t('enable')),
          h('button', { style: button, onClick: () => setOpen(!open) }, open ? t('hideDetails') : t('details')),
        ),
        h('div', { style: muted }, `${server.source?.file || ''} · ${server.transport || '—'}${server.command ? ` · ${server.command}` : ''}${server.url ? ` · ${server.url}` : ''}`),
        open && h(Detail, { server, t }),
      )
    }

    function McpTabBody({ sessionId, t }) {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState('')
      const dataRef = useRef(null)
      const busyRef = useRef('')
      const requestSeq = useRef(0)

      const load = useCallback(async (manual = false) => {
        if (busyRef.current !== '') return
        const seq = ++requestSeq.current
        if (manual || dataRef.current === null) setLoading(true)
        try {
          const result = await apiJson(`${API}?sessionId=${encodeURIComponent(sessionId)}`)
          if (seq !== requestSeq.current) return
          dataRef.current = result
          setData(result)
          setError('')
        } catch (failure) {
          if (seq === requestSeq.current) setError(t('requestFailed') + failure.message)
        } finally {
          if (seq === requestSeq.current) setLoading(false)
        }
      }, [sessionId, t])

      useEffect(() => {
        void load(true)
        const timer = setInterval(() => { void load(false) }, 3000)
        return () => clearInterval(timer)
      }, [load])

      const act = useCallback(async (payload) => {
        busyRef.current = payload.name
        setBusy(payload.name)
        const seq = ++requestSeq.current
        try {
          const result = await apiJson(API, { method: 'POST', body: JSON.stringify(payload) })
          if (seq === requestSeq.current) {
            dataRef.current = result
            setData(result)
            setError('')
          }
        } catch (failure) {
          if (seq === requestSeq.current) setError(t('requestFailed') + failure.message)
        } finally {
          busyRef.current = ''
          setBusy('')
        }
      }, [t])

      const workspace = data?.workspace
      const servers = data?.servers || []
      const workspaceDiagnostics = data?.diagnostics || []
      const hasWorkspaceError = workspaceDiagnostics.some((item) => item.severity === 'error')
      return h('div', { style: { ...text, padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', overflow: 'auto', height: '100%', boxSizing: 'border-box' } },
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '8px' } },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontWeight: 600 } }, t('tab.title')),
            workspace && h('div', { style: { ...muted, wordBreak: 'break-all' } }, `${workspace.title} · ${workspace.rootDir}`),
            data && h('div', { style: muted }, `${t('trustMode')}: ${t(`mode.${data.mode}`)}`)),
          h('button', { style: button, onClick: () => { void load(true) }, disabled: loading }, t('refresh')),
        ),
        error !== '' && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, error),
        data?.probe && h('div', {
          style: {
            ...card,
            background: 'var(--dsw-alias-bg-secondary, rgba(128,128,128,0.06))',
            color: data.probe.ok ? 'var(--dsw-alias-success, #1c8a4b)' : 'var(--dsw-alias-error, #c0392b)',
            fontSize: '12px',
          },
        }, data.probe.ok
          ? `${data.probe.name}: ${t('probeOk')} · ${t('tools')}: ${(data.probe.toolNames || []).join(', ') || '—'} · ${data.probe.durationMs}ms`
          : `${data.probe.name}: ${t('probeFail')} · ${data.probe.message}`),
        workspaceDiagnostics.map((item, index) => h('div', {
          key: `workspace-diagnostic-${index}`,
          style: { color: item.severity === 'error' ? 'var(--dsw-alias-error, #c0392b)' : 'var(--dsw-alias-text-secondary, inherit)', fontSize: '12px' },
        }, `${item.severity}: ${item.code} — ${item.message}`)),
        data === null && loading && h('div', { style: muted }, t('loading')),
        data !== null && workspace === null && h('div', { style: muted }, t('noWorkspace')),
        data !== null && workspace !== null && servers.length === 0 && !hasWorkspaceError && h('div', { style: muted }, t('empty')),
        servers.map((server) => h(ServerRow, {
          key: server.name,
          server,
          workspaceId: workspace?.id,
          mode: data.mode,
          t,
          busy,
          onAction: act,
        })),
      )
    }

    function McpSettingsPage({ t }) {
      const [data, setData] = useState(null)
      const [drafts, setDrafts] = useState({})
      const [dirty, setDirty] = useState({})
      const [errors, setErrors] = useState({})
      const [messages, setMessages] = useState({})
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState('')
      const dirtyRef = useRef({})

      const load = useCallback(async () => {
        setLoading(true)
        try {
          const result = await apiJson(`${API}?all=1`)
          setData(result)
          setDrafts((current) => {
            const next = {}
            for (const workspace of result.workspaces || []) {
              const id = workspace.workspace.id
              next[id] = dirtyRef.current[id] ? (current[id] ?? workspace.nativeContent ?? '') : (workspace.nativeContent || '')
            }
            return next
          })
          setErrors((current) => ({ _global: '' }))
        } catch (failure) {
          setErrors((current) => ({ ...current, _global: t('requestFailed') + failure.message }))
        } finally {
          setLoading(false)
        }
      }, [t])

      useEffect(() => { void load() }, [load])

      async function save(workspaceId) {
        setBusy(workspaceId)
        setMessages((current) => ({ ...current, [workspaceId]: t('saving') }))
        try {
          const result = await apiJson(API, {
            method: 'POST',
            body: JSON.stringify({ action: 'writeNative', workspaceId, content: drafts[workspaceId] ?? '' }),
          })
          setData((current) => {
            if (!current) return current
            const workspaces = current.workspaces.map((workspace) => workspace.workspace.id === workspaceId ? result : workspace)
            return { ...current, workspaces }
          })
          setDrafts((current) => ({ ...current, [workspaceId]: result.nativeContent || '' }))
          dirtyRef.current[workspaceId] = false
          setDirty((current) => ({ ...current, [workspaceId]: false }))
          setErrors((current) => ({ ...current, [workspaceId]: '' }))
          setMessages((current) => ({ ...current, [workspaceId]: t('saved') }))
        } catch (failure) {
          setErrors((current) => ({ ...current, [workspaceId]: t('requestFailed') + failure.message }))
          setMessages((current) => ({ ...current, [workspaceId]: '' }))
        } finally {
          setBusy('')
        }
      }

      const workspaces = data?.workspaces || []
      return h('div', { style: { ...text, display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontWeight: 600 } }, t('settings.label')),
            data && h('div', { style: muted }, `${t('trustMode')}: ${t(`mode.${data.mode}`)}`)),
          h('button', { style: button, disabled: loading, onClick: () => { void load() } }, t('refresh'))),
        errors._global && h('div', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, errors._global),
        data === null && loading && h('div', { style: muted }, t('loading')),
        data !== null && workspaces.length === 0 && h('div', { style: muted }, t('noWorkspaces')),
        workspaces.map((workspace) => {
          const id = workspace.workspace.id
          const servers = workspace.servers || []
          return h('div', { key: id, style: { ...card, gap: '8px' } },
            h('div', { style: { fontWeight: 600 } }, workspace.workspace.title || id),
            h('div', { style: { ...muted, ...mono, wordBreak: 'break-all' } }, workspace.workspace.rootDir || ''),
            (workspace.diagnostics || []).map((item, index) => h('div', { key: index, style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, `${item.severity}: ${item.code} — ${item.message}`)),
            servers.length === 0
              ? h('div', { style: muted }, t('noServers'))
              : servers.map((server) => h('div', { key: server.name, style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { ...mono, fontWeight: 600 } }, server.name),
                h(Badge, { tone: statusTone(server.status) }, t(`status.${server.status}`)),
                h('span', { style: muted }, `${server.source?.file || ''} · ${server.transport || '—'}`),
                server.diagnostics.filter((item) => item.severity === 'error').map((item, index) => h('span', { key: index, style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '11px' } }, item.message)))),
            h('div', { style: muted }, t('nativeLabel')),
            h('textarea', {
              value: drafts[id] ?? '',
              spellCheck: false,
              onChange: (event) => {
                const value = event.target.value
                dirtyRef.current[id] = true
                setDirty((current) => ({ ...current, [id]: true }))
                setDrafts((current) => ({ ...current, [id]: value }))
              },
              rows: 8,
              style: { ...mono, width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '8px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-primary, rgba(128,128,128,0.35))', background: 'var(--dsw-alias-bg-secondary, transparent)', color: 'inherit' },
            }),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              h('button', { style: button, disabled: busy === id, onClick: () => { void save(id) } }, busy === id ? t('saving') : t('save')),
              dirty[id] && h('span', { style: muted }, t('unsaved')),
              messages[id] && h('span', { style: muted }, messages[id]),
              errors[id] && h('span', { style: { color: 'var(--dsw-alias-error, #c0392b)', fontSize: '12px' } }, errors[id])),
          )
        }),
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

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en }), 'workspace-mcp: locale')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: 'dsh-mcp-workspace/tab',
          kind: 'workspaceMcp',
          priority: 'extension',
          title: () => t('tab.title'),
          guide: [{
            id: 'mcp',
            order: 80,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
          }],
        }), 'workspace-mcp: tab type')
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: 'dsh-mcp-workspace/tab',
          locale: NS,
          inject: () => ({ t }),
        }, McpTabBody))
        // 左侧边栏「插件」下面的独立入口，id 与 main 面板 key 相同；order 1 与现有入口同级。
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'workspace-mcp',
          order: 1,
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
