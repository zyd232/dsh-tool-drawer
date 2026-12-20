/**
 * dsh-tool-drawer — browser half.
 *
 * Hand-written client bundle in the loader's lazy-CJS factory format
 * (`window.__ModuleLoader__.load({ id: <package name>, factory })`), which is
 * what the client module system serves for a package declaring `dsh.client` and
 * exporting `./client`. No build step: the artifact IS this file.
 *
 * It contributes one Settings left-sidebar section (`settings.section`) so the
 * two modes are explained in plain language instead of as a raw config value.
 */
window.__ModuleLoader__.load({
  id: 'dsh-tool-drawer',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require('react')

    /** Must equal the bundle row id and the host settings namespace. */
    var NS = 'tool-drawer'
    var inject = ['slots', 'configForms', 'locale']

    var MESSAGES = {
      en: {
        sectionLabel: 'Tool drawer',
        intro:
          'Keeps the tool list small: only the tools on your desk stay in front of the model, the rest sit in a drawer and are fetched when needed. Turn it off to get the stock list back.',
        tabGeneral: 'General',
        tabDesk: 'Desk',
        tabMcp: 'MCP instructions',
        footerStar: 'Enjoying the plugin? Star it on GitHub',
        enableLabel: 'Enable',
        enableDesc: 'Off = every tool is listed directly, exactly like DSH does without this plugin.',
        enableOn: 'On',
        enableOff: 'Off',
        modeLabel: 'Mode',
        modeProxyTitle: 'Drawer (recommended)',
        modeProxyDesc: 'Tools stay in the drawer until they are needed. Smallest context; changing tools never stalls the model.',
        modeExpandTitle: 'Desk',
        modeExpandDesc: 'Tools you touch stay on the desk. More accurate calls, but takes more room and can stall when the list changes.',
        coreLabel: 'Always on the desk',
        coreDesc: 'These tools are always directly callable, with no search step. Empty list = shipped defaults.',
        coreChipHint: 'Press Enter to add a tool name; click × on a chip to remove it.',
        coreAddPlaceholder: 'Add a tool name…',
        coreAdd: 'Add',
        coreEmpty: 'Empty — the shipped default tools are used.',
        maxActiveLabel: 'Desk size',
        maxActiveDesc: 'Desk mode only: how many fetched tools may stay on the desk before the oldest is put back.',
        searchLimitLabel: 'Search results',
        searchLimitDesc: 'How many tools one search returns.',
        mcpLabel: 'MCP instructions in the drawer',
        mcpDesc:
          "Move every MCP server's instruction text out of the always-on system prompt, leaving a one-line summary; the model reads the full text with mcp_instructions when it needs it. The model may still use a server once before reading its rules.",
        mcpOn: 'On',
        mcpOff: 'Off',
        reset: 'Default',
        resetTitle: 'Clear your override and fall back to the shipped default',
        loading: 'Reading settings…',
        noService: 'The settings service is unavailable (the tool-drawer namespace is not mounted).',
        unavailable: 'The host does not expose the tool-drawer namespace, so there is nothing to edit.',
        readOnly: 'This connection is read-only; changes are not written to the host.',
      },
      zh: {
        sectionLabel: '工具抽屉',
        intro:
          '把工具表换小：常用的留在桌面上，其余收进抽屉，需要时再取。关掉就恢复 DSH 原样。',
        tabGeneral: '通用',
        tabDesk: '桌面',
        tabMcp: 'MCP 指令',
        footerStar: '喜欢这个插件？去 GitHub 点个 Star',
        enableLabel: '启用',
        enableDesc: '关闭 = 所有工具直接列出来，和没装插件时一样。',
        enableOn: '已启用',
        enableOff: '已关闭',
        modeLabel: '模式',
        modeProxyTitle: '抽屉模式（推荐）',
        modeProxyDesc: '工具放在抽屉里，用到才取。上下文最省，换工具不会卡。',
        modeExpandTitle: '桌面模式',
        modeExpandDesc: '摸过的工具就留在桌面上。调用更准，但占地方，切换时可能卡一下。',
        coreLabel: '常驻工具',
        coreDesc: '这些工具一直直接可用，不用搜索。留空 = 使用出厂默认。',
        coreChipHint: '回车添加工具名，点 × 移除。',
        coreAddPlaceholder: '输入工具名…',
        coreAdd: '添加',
        coreEmpty: '留空状态——正在使用出厂默认的常驻工具。',
        maxActiveLabel: '桌面容量',
        maxActiveDesc: '仅桌面模式：最多留几个工具在桌面上，超出就把最旧的收回抽屉。',
        searchLimitLabel: '搜索结果数',
        searchLimitDesc: '每次搜索返回几个工具。',
        mcpLabel: 'MCP 指令收进抽屉',
        mcpDesc:
          '把每台 MCP 服务器的操作规程移出常驻系统提示词，只留一行摘要，模型用到时用 mcp_instructions 读全文。代价是模型可能先斩后奏用一次某台服务器。',
        mcpOn: '已启用',
        mcpOff: '已关闭',
        reset: '默认',
        resetTitle: '清除你的覆盖值，回到出厂默认',
        loading: '正在读取设置…',
        noService: '设置服务不可用（tool-drawer 命名空间未挂载）。',
        unavailable: '宿主没有提供 tool-drawer 命名空间，这里没有可编辑的内容。',
        readOnly: '当前连接只读，改动不会写入宿主。',
      },
    }

    var h = React.createElement
    // Palette: host --dsw-alias-* tokens first, then a light-dark() fallback
    // pair so both DSH themes degrade gracefully.
    var TOK = {
      bg: 'var(--dsw-alias-bg-base, light-dark(#fafafa, #0f0f0f))',
      surface: 'var(--dsw-alias-bg-layer-1, light-dark(#ffffff, #212123))',
      surface2: 'var(--dsw-alias-bg-layer-2, light-dark(#f5f5f5, #292929))',
      border: 'var(--dsw-alias-border-l1, light-dark(#e5e5e5, #3c3c3d))',
      borderStrong: 'var(--dsw-alias-border-l2, light-dark(#d4d4d4, #4a4a4c))',
      text: 'var(--dsw-alias-label-primary, light-dark(#292929, #f5f5f5))',
      muted: 'var(--dsw-alias-label-secondary, light-dark(#65676b, #a2a4a6))',
      accent: 'var(--dsw-alias-brand-primary, light-dark(#4176e6, #7aaaff))',
      font: 'var(--dsw-font-family, inherit)',
      mono: 'var(--ds-font-family-code, var(--dsh-font-family-code, ui-monospace, monospace))',
    }
    var rowStyle = { display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px 0' }
    var labelStyle = { fontSize: '14px', fontWeight: 600, color: TOK.text }
    var hintStyle = { fontSize: '13px', color: TOK.muted, lineHeight: 1.5 }
    var controlHeight = '36px'
    var inputStyle = {
      height: controlHeight,
      boxSizing: 'border-box',
      padding: '0 12px',
      fontSize: '14px',
      borderRadius: '8px',
      border: '1px solid ' + TOK.borderStrong,
      background: TOK.bg,
      color: TOK.text,
      fontFamily: TOK.font,
    }
    var buttonStyle = Object.assign({}, inputStyle, {
      width: 'auto',
      flex: '0 0 auto',
      whiteSpace: 'nowrap',
      display: 'inline-flex',
      alignItems: 'center',
      cursor: 'pointer',
      fontWeight: 600,
    })

    function Hint(text) {
      return h('div', { style: hintStyle }, text)
    }

    function Field(props) {
      var draft = React.useState(String(props.value ?? ''))
      var text = draft[0]
      var setText = draft[1]
      React.useEffect(
        function () {
          setText(String(props.value ?? ''))
        },
        [props.value],
      )
      var control
      if (props.type === 'switch') {
        var on = props.value === true
        // Solid status dot with a soft glow: green when on, red when off.
        var dot = h('span', {
          'aria-hidden': true,
          style: {
            flex: '0 0 auto',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: on
              ? 'var(--dsw-alias-state-success-primary, light-dark(#2f7d4f, #4ed17e))'
              : 'var(--dsw-alias-state-error-primary, light-dark(#b4232d, #f87171))',
            boxShadow: on
              ? '0 0 6px 1px var(--dsw-alias-state-success-primary, light-dark(#2f7d4f, #4ed17e))'
              : '0 0 6px 1px var(--dsw-alias-state-error-primary, light-dark(#b4232d, #f87171))',
          },
        })
        control = h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': on,
            'aria-label': props.label,
            disabled: props.disabled === true,
            onClick: function () {
              props.onCommit(!on)
            },
            style: Object.assign({}, inputStyle, { width: 'auto', minWidth: '72px', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '8px' }),
          },
          dot,
          on ? props.onLabel : props.offLabel,
        )
      } else if (props.type === 'textarea') {
        control = h('textarea', {
          rows: 3,
          value: text,
          disabled: props.disabled,
          'aria-label': props.label,
          style: Object.assign({}, inputStyle, { resize: 'vertical', fontFamily: 'inherit' }),
          onChange: function (event) {
            setText(event.currentTarget.value)
          },
          onBlur: function () {
            props.onCommit(text)
          },
        })
      } else {
        control = h('input', {
          type: props.type === 'number' ? 'number' : 'text',
          value: text,
          step: props.type === 'number' ? 1 : undefined,
          disabled: props.disabled,
          'aria-label': props.label,
          style: inputStyle,
          onChange: function (event) {
            setText(event.currentTarget.value)
          },
          onBlur: function () {
            if (props.type === 'number') {
              var parsed = Number(text)
              if (!Number.isFinite(parsed) || parsed < 1) {
                setText(String(props.value ?? ''))
                return
              }
              props.onCommit(parsed)
              return
            }
            props.onCommit(text)
          },
          onKeyDown: function (event) {
            if (event.key === 'Enter') event.currentTarget.blur()
          },
        })
      }
      return h(
        'div',
        { style: rowStyle },
        h('div', { style: labelStyle }, props.label),
        props.description ? Hint(props.description) : null,
        h(
          'div',
          { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          control,
          h(
            'button',
            {
              type: 'button',
              disabled: props.disabled || props.overridden !== true,
              title: props.resetTitle,
              onClick: function () {
                props.onReset()
              },
              style: Object.assign({}, inputStyle, {
                width: 'auto',
                cursor: props.overridden === true ? 'pointer' : 'default',
                opacity: props.overridden === true ? 1 : 0.45,
              }),
            },
            props.resetLabel,
          ),
        ),
      )
    }

    function ModeCard(props) {
      var selected = props.selected === true
      return h(
        'button',
        {
          type: 'button',
          disabled: props.disabled === true,
          'aria-pressed': selected,
          onClick: props.onSelect,
          style: {
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            textAlign: 'left',
            padding: '12px 14px',
            borderRadius: '12px',
            border: selected
              ? '2px solid ' + TOK.accent
              : '1px solid ' + TOK.border,
            background: selected
              ? 'color-mix(in srgb, ' + TOK.accent + ' 12%, ' + TOK.bg + ')'
              : 'transparent',
            color: TOK.text,
            cursor: props.disabled === true ? 'default' : 'pointer',
          },
        },
        h('div', { style: { fontSize: '14px', fontWeight: 700, color: TOK.text } }, props.title),
        h('div', { style: hintStyle }, props.description),
      )
    }

    /** Split a core-tools value the same way the host does. */
    function parseCoreList(value) {
      return String(value ?? '')
        .split(/[\s,，]+/u)
        .map(function (part) { return part.trim() })
        .filter(function (part) { return part !== '' })
    }

    /**
     * The core-tools editor: current entries as removable chips plus an input
     * that adds one name per Enter, instead of one raw comma-separated string.
     */
    function ChipEditor(props) {
      var chips = parseCoreList(props.value)
      var draft = React.useState('')
      var text = draft[0]
      var setText = draft[1]
      var commit = function (next) {
        if (!props.disabled) props.onCommit(next.length > 0 ? next.join(', ') : '')
      }
      var add = function () {
        var name = text.trim()
        setText('')
        if (name === '' || chips.indexOf(name) >= 0) return
        commit(chips.concat([name]))
      }
      var chipStyle = {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '3px 6px 3px 10px',
        borderRadius: '999px',
        border: '1px solid ' + TOK.border,
        background: TOK.surface2,
        color: TOK.text,
        fontSize: '13px',
        fontFamily: TOK.mono,
      }
      var removeStyle = {
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        opacity: 0.6,
        cursor: props.disabled === true ? 'default' : 'pointer',
        fontSize: '13px',
        lineHeight: 1,
        padding: '2px 4px',
      }
      return h(
        'div',
        { style: rowStyle },
        h('div', { style: labelStyle }, props.label),
        h('div', { style: hintStyle }, props.description),
        h(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
          chips.length === 0
            ? h('span', { style: hintStyle }, props.emptyHint)
            : chips.map(function (chip) {
                return h(
                  'span',
                  { key: chip, style: chipStyle },
                  chip,
                  h(
                    'button',
                    {
                      type: 'button',
                      disabled: props.disabled === true,
                      'aria-label': '移除 ' + chip,
                      title: '移除',
                      style: removeStyle,
                      onClick: function () {
                        commit(chips.filter(function (item) { return item !== chip }))
                      },
                    },
                    '×',
                  ),
                )
              }),
        ),
        h(
          'div',
          { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h('input', {
            type: 'text',
            value: text,
            disabled: props.disabled,
            placeholder: props.addPlaceholder,
            'aria-label': props.addPlaceholder,
            style: Object.assign({}, inputStyle, { flex: '1 1 auto', minWidth: 0 }),
            onChange: function (event) {
              setText(event.currentTarget.value)
            },
            onKeyDown: function (event) {
              if (event.key === 'Enter') add()
            },
          }),
          h(
            'button',
            {
              type: 'button',
              disabled: props.disabled || text.trim() === '',
              style: Object.assign({}, buttonStyle, { opacity: text.trim() === '' ? 0.45 : 1 }),
              onClick: add,
            },
            props.addLabel,
          ),
          h(
            'button',
            {
              type: 'button',
              disabled: props.disabled || props.overridden !== true,
              title: props.resetTitle,
              onClick: props.onReset,
              style: Object.assign({}, buttonStyle, { opacity: props.overridden === true ? 1 : 0.45 }),
            },
            props.resetLabel,
          ),
        ),
        h('div', { style: hintStyle }, props.chipHint),
      )
    }

    /** The settings-nav icon: an open drawer, drawn to inherit the theme. */
    function DrawerIcon(props) {
      var size = Number(props && props.size) > 0 ? Number(props.size) : 18
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': true },
        h('rect', { x: 3, y: 9, width: 18, height: 11, rx: 2 }),
        h('path', { d: 'M3 13h18' }),
        h('path', { d: 'M10 16.5h4' }),
        h('path', { d: 'M6 5.5h12' }),
      )
    }

    /** The segmented tab bar under the page title. */
    function TabBar(props) {
      var tabStyle = {
        flex: '1 1 0',
        height: '30px',
        border: '1px solid transparent',
        borderRadius: '8px',
        fontSize: '14px',
        fontFamily: TOK.font,
        cursor: 'pointer',
        background: 'transparent',
        color: TOK.muted,
      }
      var activeStyle = {
        background: TOK.surface2,
        border: '1px solid ' + TOK.border,
        boxSizing: 'border-box',
        fontWeight: 600,
        color: TOK.text,
      }
      return h(
        'div',
        {
          role: 'tablist',
          style: {
            display: 'flex',
            gap: '4px',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid ' + TOK.border,
            background: TOK.surface,
          },
        },
        props.tabs.map(function (tab) {
          var selected = tab.id === props.active
          return h(
            'button',
            {
              key: tab.id,
              type: 'button',
              role: 'tab',
              'aria-selected': selected,
              style: Object.assign({}, tabStyle, selected ? activeStyle : {}),
              onClick: function () {
                props.onSelect(tab.id)
              },
            },
            tab.label,
          )
        }),
      )
    }

    /** The GitHub mark, drawn to inherit the theme. */
    function GitHubIcon(props) {
      var size = Number(props && props.size) > 0 ? Number(props.size) : 14
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('path', {
          d: 'M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 2.87-.39c.97 0 1.95.13 2.87.39 2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.56A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z',
        }),
      )
    }

    /** The footer link row: GitHub mark plus the star-it copy. */
    function Footer(props) {
      return h(
        'div',
        {
          style: {
            borderTop: '1px solid ' + TOK.border,
            paddingTop: '10px',
            marginTop: 'auto',
            display: 'flex',
            justifyContent: 'flex-end',
          },
        },
        h(
          'a',
          {
            href: props.href,
            target: '_blank',
            rel: 'noreferrer',
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontFamily: TOK.font,
              color: TOK.muted,
              textDecoration: 'none',
            },
          },
          h(GitHubIcon, { size: 14 }),
          props.label,
        ),
      )
    }

    function Section(props) {
      var form = props && props.form
      var t = props && typeof props.t === 'function' ? props.t : function (key) { return key }
      var localeFace = props && props.localeFace
      var bump = React.useState(0)
      var setBump = bump[1]
      React.useEffect(
        function () {
          if (!localeFace || typeof localeFace.subscribe !== 'function') return undefined
          return localeFace.subscribe(function () {
            setBump(function (n) { return n + 1 })
          })
        },
        [localeFace],
      )

      var state = React.useState(function () {
        return form ? form.getSnapshot() : undefined
      })
      var snapshot = state[0]
      var setSnapshot = state[1]
      React.useEffect(
        function () {
          if (!form) return undefined
          setSnapshot(form.getSnapshot())
          return form.subscribe(function () {
            setSnapshot(form.getSnapshot())
          })
        },
        [form],
      )

      if (!form || !snapshot) return Hint(t('noService'))
      if (snapshot.status === 'loading') return Hint(t('loading'))
      if (snapshot.status === 'unavailable' || snapshot.value === undefined) return Hint(t('unavailable'))

      var value = snapshot.value
      var user = snapshot.user && typeof snapshot.user === 'object' ? snapshot.user : {}
      var writable = snapshot.writable === true
      var set = function (field, next) {
        if (!writable) return
        void form.set(field, next)
      }
      var unset = function (field) {
        if (!writable) return
        void form.unset(field)
      }
      var overridden = function (field) {
        return Object.prototype.hasOwnProperty.call(user, field)
      }
      var field = function (id, extra) {
        return Object.assign(
          {
            resetLabel: t('reset'),
            resetTitle: t('resetTitle'),
            disabled: !writable,
            overridden: overridden(id),
            onCommit: function (next) {
              set(id, next)
            },
            onReset: function () {
              unset(id)
            },
          },
          extra,
        )
      }

      var mode = value.mode === 'expand' ? 'expand' : 'proxy'
      var tabs = React.useState('general')
      var activeTab = tabs[0]
      var setActiveTab = tabs[1]

      var generalTab = h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
        h(Field, field('enabled', {
          label: t('enableLabel'),
          description: t('enableDesc'),
          onLabel: t('enableOn'),
          offLabel: t('enableOff'),
          type: 'switch',
          value: value.enabled === true,
        })),
        h('div', { style: rowStyle },
          h('div', { style: labelStyle }, t('modeLabel')),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
            h(ModeCard, {
              title: t('modeProxyTitle'),
              description: t('modeProxyDesc'),
              selected: mode === 'proxy',
              disabled: !writable,
              onSelect: function () {
                set('mode', 'proxy')
              },
            }),
            h(ModeCard, {
              title: t('modeExpandTitle'),
              description: t('modeExpandDesc'),
              selected: mode === 'expand',
              disabled: !writable,
              onSelect: function () {
                set('mode', 'expand')
              },
            }),
          ),
        ),
      )

      var deskTab = h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
        h(ChipEditor, {
          label: t('coreLabel'),
          description: t('coreDesc'),
          chipHint: t('coreChipHint'),
          emptyHint: t('coreEmpty'),
          addPlaceholder: t('coreAddPlaceholder'),
          addLabel: t('coreAdd'),
          value: value.coreTools,
          disabled: !writable,
          overridden: overridden('coreTools'),
          onCommit: function (next) { set('coreTools', next) },
          onReset: function () { unset('coreTools') },
          resetLabel: t('reset'),
          resetTitle: t('resetTitle'),
        }),
        h(Field, field('maxActive', {
          label: t('maxActiveLabel'),
          description: t('maxActiveDesc'),
          type: 'number',
          value: value.maxActive,
        })),
        h(Field, field('searchLimit', {
          label: t('searchLimitLabel'),
          description: t('searchLimitDesc'),
          type: 'number',
          value: value.searchLimit,
        })),
      )

      var mcpTab = h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
        h(Field, field('mcpInstructions', {
          label: t('mcpLabel'),
          description: t('mcpDesc'),
          onLabel: t('mcpOn'),
          offLabel: t('mcpOff'),
          type: 'switch',
          value: value.mcpInstructions === true,
        })),
      )

      var tabContent = activeTab === 'desk' ? deskTab : activeTab === 'mcp' ? mcpTab : generalTab

      return h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            boxSizing: 'border-box',
            height: '100%',
            minHeight: 0,
            background: TOK.bg,
            color: TOK.text,
            fontFamily: TOK.font,
            fontSize: '14px',
            lineHeight: 1.6,
            padding: '20px 24px',
            borderRadius: '12px',
          },
        },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
          h('div', { style: { fontSize: '20px', fontWeight: 700, color: TOK.text } }, t('sectionLabel')),
          Hint(t('intro')),
        ),
        h(TabBar, {
          active: activeTab,
          onSelect: setActiveTab,
          tabs: [
            { id: 'general', label: t('tabGeneral') },
            { id: 'desk', label: t('tabDesk') },
            { id: 'mcp', label: t('tabMcp') },
          ],
        }),
        h(
          'div',
          { style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' } },
          tabContent,
        ),
        writable ? null : Hint(t('readOnly')),
        h(Footer, { href: 'https://github.com/zyd232/dsh-tool-drawer', label: t('footerStar') }),
      )
    }

    function apply(ctx) {
      var locale = ctx.locale
      var t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : function (key) { return key }

      if (locale && typeof locale.register === 'function') {
        ctx.effect(
          function () {
            var disposers = []
            for (var id of ['en', 'zh']) {
              try {
                disposers.push(locale.register(NS, id, MESSAGES[id]))
              } catch (error) {
                // keep the remaining locales; the fallback chain covers the gap
              }
            }
            return function () {
              for (var dispose of disposers) {
                try {
                  dispose()
                } catch (error) {
                  // disposers are idempotent; ignore
                }
              }
            }
          },
          'tool-drawer: dictionaries',
        )
      }

      var forms = ctx.configForms
      if (!forms || typeof forms.get !== 'function') return
      var form = forms.get(NS)
      // A drawer-shaped icon for the settings nav, matching the section id.
      if (ctx.slots && typeof ctx.slots.inject === 'function') {
        ctx.effect(
          function () {
            return ctx.slots.inject('settings.section.icon', function () {
              return ctx.slots.register({ name: 'settings.section.icon', id: NS }, DrawerIcon)
            })
          },
          'tool-drawer: settings icon',
        )
      }
      var register = function () {
        return ctx.slots.inject('settings.section', function () {
          return ctx.slots.register(
            {
              name: 'settings.section',
              id: NS,
              order: 56,
              label: function () {
                return t('sectionLabel')
              },
              locale: NS,
              inject: function () {
                return { form: form, t: t, localeFace: locale }
              },
            },
            Section,
          )
        })
      }
      if (typeof forms.whileServed !== 'function') {
        ctx.effect(register, 'tool-drawer: settings section')
        return
      }
      ctx.effect(
        function () {
          return forms.whileServed([NS], register)
        },
        'tool-drawer: settings section',
      )
    }

    exports.apply = apply
    exports.inject = inject
    exports.MESSAGES = MESSAGES
    return module.exports
  },
})
