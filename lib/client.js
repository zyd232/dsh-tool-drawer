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
    // DSH's client primitives supply the anchored Menu (search, keyboard
    // navigation, dismissal) the comboboxes are built on; a host without them
    // degrades to a plain text input.
    var primitives = null
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives/client')
    } catch (error) {
      primitives = null
    }

    /** Must equal the bundle row id and the host settings namespace. */
    var NS = 'tool-drawer'
    var inject = ['slots', 'configForms', 'locale', 'workspaces', 'remote', 'remote.agentPresets']

    var MESSAGES = {
      en: {
        sectionLabel: 'Tool drawer',
        intro:
          'Keeps the tool list small: only the tools on your desk stay in front of the model, the rest sit in a drawer and are fetched when needed. Turn it off to get the stock list back.',
        tabGeneral: 'General',
        tabDesk: 'Desk',
        tabAgents: 'Agent rules',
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
        coreWildcardHint:
          'Wildcard syntax: an entry ending in * matches every tool whose name starts with that prefix — mcp__comfy-mcp__* keeps a whole MCP server on the desk, while read still matches only read. Exact names and wildcards can be mixed freely.',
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
        rulesIntro:
          'Give specific agents their own desk: match by agent preset name or workspace directory, override the always-on tool list, or skip the drawer entirely. The first matching rule wins.',
        rulesEmpty: 'No rules yet — every agent uses the settings above.',
        ruleAdd: 'Add rule',
        ruleTitle: 'Rule',
        rulePresetPlaceholder: 'Agent preset name (exact match)',
        ruleCwdPlaceholder: 'Workspace directory (prefix match)',
        ruleMatchHint: 'Match on preset, directory, or both; at least one is required.',
        rulePickerHint: 'Pick from the dropdown, or just type a custom value — anything goes.',
        rulePickerSearch: 'Filter…',
        rulePickerNoMatch: 'No matches — keep typing to use your own value.',
        ruleExemptLabelOn: 'Drawer skipped',
        ruleExemptLabelOff: 'Drawer applies',
        ruleExemptDescOn: 'This agent sees every tool directly, as if the plugin were off.',
        ruleExemptDescOff: 'The drawer hides tools from this agent as usual.',
        ruleCoreLabel: 'Always on the desk',
        ruleCoreDesc: "This rule's tool list; wildcards work the same way here (mcp__server__*). Empty = the global list from the Desk tab.",
        ruleRemove: 'Remove this rule',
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
        tabAgents: 'Agent 规则',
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
        coreWildcardHint:
          '通配符语法：以 * 结尾的条目会匹配所有以该前缀开头的工具名——mcp__comfy-mcp__* 让整台 MCP 服务器都常驻桌面，而 read 仍然只匹配 read 本身。精确名和通配符可以自由混用。',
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
        rulesIntro:
          '给特定 agent 单独的桌面：按 agent preset 名或工作目录匹配，覆盖常驻工具列表，或让它完全跳过抽屉。第一条命中的规则生效。',
        rulesEmpty: '还没有规则——所有 agent 都用上面的全局设置。',
        ruleAdd: '添加规则',
        ruleTitle: '规则',
        rulePresetPlaceholder: 'Agent preset 名（精确匹配）',
        ruleCwdPlaceholder: '工作目录（前缀匹配）',
        ruleMatchHint: 'preset 和目录可以同时填，至少要填一个。',
        rulePickerHint: '可以从下拉列表里选，也可以直接手输自定义值。',
        rulePickerSearch: '过滤…',
        rulePickerNoMatch: '没有匹配项——继续输入即可使用自定义值。',
        ruleExemptLabelOn: '已跳过抽屉',
        ruleExemptLabelOff: '抽屉生效中',
        ruleExemptDescOn: '这个 agent 直接看到全部工具，等同于没装插件。',
        ruleExemptDescOff: '这个 agent 照常收起工具，用时从抽屉里取。',
        ruleCoreLabel: '常驻工具',
        ruleCoreDesc: '这条规则的常驻工具列表，通配符规则相同（mcp__服务器__*）。留空 = 用「桌面」标签页里的全局列表。',
        ruleRemove: '移除这条规则',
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

    /** Solid status dot with a soft glow: green when on, red when off. */
    function StatusDot(props) {
      var on = props.on === true
      var tone = on
        ? 'var(--dsw-alias-state-success-primary, light-dark(#2f7d4f, #4ed17e))'
        : 'var(--dsw-alias-state-error-primary, light-dark(#b4232d, #f87171))'
      return h('span', {
        'aria-hidden': true,
        style: {
          flex: '0 0 auto',
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          background: tone,
          boxShadow: '0 0 6px 1px ' + tone,
        },
      })
    }

    /** The shared switch control: status dot plus the state's own label. */
    function SwitchButton(props) {
      var on = props.value === true
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': on,
          'aria-label': props.ariaLabel,
          title: props.title,
          disabled: props.disabled === true,
          onClick: function () {
            props.onToggle(!on)
          },
          style: Object.assign({}, inputStyle, {
            width: 'auto',
            minWidth: '72px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }),
        },
        // `invert` flips which state reads as healthy: the drawer switch treats
        // "drawer active" as the good state and "drawer skipped" as the warning.
        h(StatusDot, { on: props.invert === true ? !on : on }),
        on ? props.onLabel : props.offLabel,
      )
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
        control = h(SwitchButton, {
          value: props.value,
          ariaLabel: props.label,
          disabled: props.disabled,
          onLabel: props.onLabel,
          offLabel: props.offLabel,
          onToggle: function (next) {
            props.onCommit(next)
          },
        })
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

    /**
     * A combobox text input: type a free value, or pick one from the host's
     * anchored Menu (with its own search when the list is long). The chevron
     * is always visible, so the dropdown does not hide until hover.
     */
    function InlineInput(props) {
      var options = Array.isArray(props.options) ? props.options : []
      var draft = React.useState(props.value == null ? '' : String(props.value))
      var text = draft[0]
      var setText = draft[1]
      React.useEffect(
        function () {
          setText(props.value == null ? '' : String(props.value))
        },
        [props.value],
      )
      var openState = React.useState(false)
      var open = openState[0]
      var setOpen = openState[1]
      var queryState = React.useState('')
      var query = queryState[0]
      var setQuery = queryState[1]
      var anchorRef = React.useRef(null)
      var commitText = function (next) {
        var current = props.value == null ? '' : String(props.value)
        if (next !== current) props.onCommit(next)
      }
      var hasMenu = options.length > 0 && primitives !== null && typeof primitives.Menu === 'function'
      return h(
        'div',
        { style: { flex: '1 1 auto', minWidth: 0, position: 'relative', display: 'flex' } },
        h('input', {
          type: 'text',
          value: text,
          disabled: props.disabled,
          placeholder: props.placeholder,
          'aria-label': props.placeholder,
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
          ref: anchorRef,
          style: Object.assign({}, inputStyle, { flex: '1 1 auto', minWidth: 0, paddingRight: hasMenu ? '30px' : '12px' }),
          onChange: function (event) {
            setText(event.currentTarget.value)
          },
          onFocus: function () {
            if (hasMenu) setOpen(true)
          },
          onBlur: function () {
            commitText(text.trim())
          },
          onKeyDown: function (event) {
            if (event.key === 'Enter') {
              commitText(text.trim())
              event.currentTarget.blur()
            } else if (event.key === 'ArrowDown' && hasMenu) {
              event.preventDefault()
              setOpen(true)
            }
          },
        }),
        hasMenu
          ? h(
              'button',
              {
                type: 'button',
                disabled: props.disabled === true,
                'aria-label': props.placeholder,
                tabIndex: -1,
                onClick: function () {
                  setOpen(!open)
                },
                style: {
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  right: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  border: 'none',
                  background: 'transparent',
                  color: TOK.muted,
                  cursor: 'pointer',
                  padding: '0 4px',
                },
              },
              typeof primitives.IconChevronDownOutlineRegular === 'function'
                ? h(primitives.IconChevronDownOutlineRegular, { size: 14 })
                : '▾',
            )
          : null,
        open && hasMenu
          ? h(primitives.Menu, {
              open: true,
              onClose: function () {
                setOpen(false)
              },
              anchorRef: anchorRef,
              portal: true,
              side: 'bottom',
              selectedId: props.value == null || String(props.value) === '' ? undefined : String(props.value),
              items: options.map(function (option) {
                return { id: option.value, label: option.label || option.value }
              }),
              onSelect: function (id) {
                setText(String(id))
                commitText(String(id))
                setOpen(false)
              },
              search:
                options.length > 6
                  ? {
                      label: props.searchLabel,
                      value: query,
                      onChange: setQuery,
                      emptyMessage: props.noMatchHint,
                    }
                  : undefined,
            })
          : null,
      )
    }

    /**
     * Feed dropdown options from a source that may be sync or async, and may
     * push updates through `watch(pull)`. The component only ever sees an
     * array of `{value, label}`; where the values come from stays behind
     * `load` / `watch`.
     * @param {() => ({value: string, label?: string}[] | Promise<{value: string, label?: string}[]>)} load
     * @param {((pull: () => void) => (() => void) | undefined)} [watch]
     * @param {unknown} key - identity of the source; changing it re-reads.
     * @returns {{value: string, label?: string}[]} the options.
     */
    function useOptions(load, watch, key) {
      var state = React.useState([])
      var options = state[0]
      var setOptions = state[1]
      var holders = React.useRef(null)
      holders.current = { load: load, watch: watch }
      React.useEffect(
        function () {
          var cancelled = false
          var pull = function () {
            var current = holders.current
            if (current === null) return
            var outcome
            try {
              outcome = current.load()
            } catch (error) {
              return
            }
            var apply = function (next) {
              if (!cancelled && Array.isArray(next)) setOptions(next)
            }
            if (outcome !== null && typeof outcome === 'object' && typeof outcome.then === 'function') {
              outcome.then(apply, function () {})
            } else {
              apply(outcome)
            }
          }
          pull()
          var stop
          if (holders.current !== null && typeof holders.current.watch === 'function') {
            try {
              stop = holders.current.watch(pull)
            } catch (error) {
              stop = undefined
            }
          }
          return function () {
            cancelled = true
            if (typeof stop === 'function') stop()
          }
        },
        [key],
      )
      return options
    }

    /**
     * Titles for DSH's built-in presets. The roster API leaves their `name`
     * empty (the preset settings UI keeps its own locale dictionary), so the
     * combobox mirrors those titles instead of showing bare ids.
     */
    var BUILT_IN_PRESET_TITLES = {
      standard: { en: 'Standard mode', zh: '标准模式' },
      chat: { en: 'Chat mode', zh: '聊天模式' },
      ptc: { en: 'PTC mode', zh: 'PTC 模式' },
      minimal: { en: 'Minimal mode', zh: '极简模式' },
      cordis: { en: 'Creator mode', zh: '创造模式' },
    }

    /** Preset dropdown options from the host's agent-preset roster, if present. */
    function readPresetOptions(remote, language) {
      var service = remote && remote.agentPresets
      if (!service || typeof service.list !== 'function') return []
      return service.list().then(function (result) {
        if (!result || result.ok !== true) return []
        var presets = result.value && Array.isArray(result.value.presets) ? result.value.presets : []
        return presets
          .map(function (preset) {
            var id = String(preset.id ?? '')
            if (id === '') return null
            var builtIn = BUILT_IN_PRESET_TITLES[id]
            var title = preset.name || (builtIn ? builtIn[language] || builtIn.en : '')
            var paren = language === 'zh' ? '（' + id + '）' : ' (' + id + ')'
            return { value: id, label: title ? title + paren : id }
          })
          .filter(function (option) {
            return option !== null
          })
      })
    }

    /** Workspace-directory dropdown options from the workspace list, if present. */
    function readCwdOptions(workspaces) {
      var list = workspaces && workspaces.list
      if (!list || typeof list.getSnapshot !== 'function') return []
      var items = list.getSnapshot().items
      return (Array.isArray(items) ? items : [])
        .map(function (item) {
          var path = String(item.path ?? '')
          if (path === '') return null
          return { value: path, label: item.title && item.title !== path ? item.title + ' — ' + path : path }
        })
        .filter(function (option) {
          return option !== null
        })
    }

    /** Parse the stored rules JSON; a broken document reads as no rules. */
    function parseRules(value) {
      if (typeof value !== 'string' || value.trim() === '') return []
      try {
        var parsed = JSON.parse(value)
        return Array.isArray(parsed) ? parsed : []
      } catch (error) {
        return []
      }
    }

    /**
     * The agent-rules editor: one card per rule (preset / directory matchers,
     * an exempt switch, and its own desk-tool chips), stored as a JSON array
     * in the `agentRules` setting.
     */
    function AgentRulesEditor(props) {
      var t = props.t
      var stored = parseRules(props.value)
      // Optimistic edits: the host write is a settings.yaml round trip, so
      // render the change immediately and let the stored value catch up.
      var draftState = React.useState(null)
      var draft = draftState[0]
      var setDraft = draftState[1]
      var storedKey = JSON.stringify(stored)
      React.useEffect(
        function () {
          if (draft !== null && JSON.stringify(draft) === storedKey) setDraft(null)
        },
        [storedKey, draft],
      )
      var rules = draft !== null ? draft : stored
      var commit = function (next) {
        if (props.disabled === true) return
        setDraft(next)
        props.onCommit(next.length > 0 ? JSON.stringify(next, null, 2) : '')
      }
      var update = function (index, patch) {
        commit(
          rules.map(function (rule, i) {
            return i === index ? Object.assign({}, rule, patch) : rule
          }),
        )
      }
      var remove = function (index) {
        commit(
          rules.filter(function (_, i) {
            return i !== index
          }),
        )
      }
      var add = function () {
        commit(rules.concat([{ preset: '', cwd: '', exempt: false }]))
      }
      var cardStyle = {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px 14px',
        borderRadius: '12px',
        border: '1px solid ' + TOK.border,
        background: TOK.surface,
      }
      var removeButtonFor = function (index) {
        return h(
          'button',
          {
            type: 'button',
            disabled: props.disabled === true,
            title: t('ruleRemove'),
            'aria-label': t('ruleRemove'),
            onClick: function () {
              remove(index)
            },
            style: {
              border: 'none',
              background: 'transparent',
              color: TOK.muted,
              cursor: props.disabled === true ? 'default' : 'pointer',
              fontSize: '16px',
              lineHeight: 1,
              padding: '4px 6px',
            },
          },
          '×',
        )
      }
      var cards = rules.map(function (rule, index) {
        var exempt = rule.exempt === true
        return h(
          'div',
          { key: index, style: cardStyle },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
            h('div', { style: labelStyle }, t('ruleTitle') + ' ' + (index + 1)),
            removeButtonFor(index),
          ),
          h(
            'div',
            { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(InlineInput, {
              value: rule.preset,
              placeholder: t('rulePresetPlaceholder'),
              options: props.presetOptions,
              searchLabel: t('rulePickerSearch'),
              noMatchHint: t('rulePickerNoMatch'),
              disabled: props.disabled === true,
              onCommit: function (next) {
                update(index, { preset: next })
              },
            }),
            h(InlineInput, {
              value: rule.cwd,
              placeholder: t('ruleCwdPlaceholder'),
              options: props.cwdOptions,
              searchLabel: t('rulePickerSearch'),
              noMatchHint: t('rulePickerNoMatch'),
              disabled: props.disabled === true,
              onCommit: function (next) {
                update(index, { cwd: next })
              },
            }),
          ),
          h('div', { style: hintStyle }, t('ruleMatchHint') + ' ' + t('rulePickerHint')),
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-start' } },
            h(SwitchButton, {
              value: exempt,
              invert: true,
              disabled: props.disabled === true,
              title: exempt ? t('ruleExemptDescOn') : t('ruleExemptDescOff'),
              ariaLabel: t('ruleExemptLabelOn'),
              onLabel: t('ruleExemptLabelOn'),
              offLabel: t('ruleExemptLabelOff'),
              onToggle: function (next) {
                update(index, { exempt: next })
              },
            }),
            h('div', { style: hintStyle }, exempt ? t('ruleExemptDescOn') : t('ruleExemptDescOff')),
          ),
          exempt
            ? null
            : h(ChipEditor, {
                label: t('ruleCoreLabel'),
                description: t('ruleCoreDesc'),
                chipHint: t('coreChipHint'),
                emptyHint: t('coreEmpty'),
                addPlaceholder: t('coreAddPlaceholder'),
                addLabel: t('coreAdd'),
                value: Array.isArray(rule.core) ? rule.core.join(', ') : rule.core,
                disabled: props.disabled === true,
                overridden: true,
                onCommit: function (next) {
                  update(index, { core: next })
                },
                onReset: function () {
                  update(index, { core: '' })
                },
                resetLabel: t('reset'),
                resetTitle: t('resetTitle'),
              }),
        )
      })
      return h(
        'div',
        { style: rowStyle },
        h('div', { style: labelStyle }, t('tabAgents')),
        h('div', { style: hintStyle }, t('rulesIntro')),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          cards.length === 0 ? h('div', { style: hintStyle }, t('rulesEmpty')) : cards,
        ),
        h(
          'div',
          { style: { display: 'flex', gap: '8px' } },
          h(
            'button',
            {
              type: 'button',
              disabled: props.disabled === true,
              onClick: add,
              style: Object.assign({}, buttonStyle, { opacity: props.disabled === true ? 0.45 : 1 }),
            },
            '+ ' + t('ruleAdd'),
          ),
        ),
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
        h('div', { style: hintStyle }, t('coreWildcardHint')),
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

      // DSH resolves its UI language from the app/browser locale tags, so the
      // same test keeps these fallback titles in step with the rest of the panel.
      var language = /^zh/i.test(String((globalThis.navigator && globalThis.navigator.language) || '')) ? 'zh' : 'en'
      var presetOptions = useOptions(
        function () {
          return readPresetOptions(props.remote, language)
        },
        undefined,
        props.remote,
      )
      var cwdOptions = useOptions(
        function () {
          return readCwdOptions(props.workspaces)
        },
        function (pull) {
          var list = props.workspaces && props.workspaces.list
          if (!list || typeof list.subscribe !== 'function') return undefined
          return list.subscribe(pull)
        },
        props.workspaces,
      )

      var agentsTab = h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
        h(AgentRulesEditor, {
          t: t,
          value: value.agentRules,
          disabled: !writable,
          presetOptions: presetOptions,
          cwdOptions: cwdOptions,
          onCommit: function (next) { set('agentRules', next) },
        }),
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

      var tabContent = activeTab === 'desk' ? deskTab : activeTab === 'agents' ? agentsTab : activeTab === 'mcp' ? mcpTab : generalTab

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
            { id: 'agents', label: t('tabAgents') },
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
                return { form: form, t: t, localeFace: locale, workspaces: ctx.workspaces, remote: ctx.remote }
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
