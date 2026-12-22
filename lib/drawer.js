/**
 * dsh-tool-drawer — pure helpers.
 *
 * Everything here is deterministic and side-effect free so it can be unit
 * tested without a running harness: config normalization, the hidden-tool
 * manifest text, keyword ranking, and the group labels.
 *
 * @module dsh-tool-drawer/drawer
 */

/** Tools the model always sees, even when the drawer is on. */
export const DEFAULT_CORE = [
  'read',
  'write',
  'edit',
  'glob',
  'grep',
  'pwsh',
  'todo_write',
  'skill',
  'ask_user_question',
  'present',
  // Named directly by DSH's own instructions, so a direct call is expected
  // mid-turn: background jobs and agent-to-agent messaging.
  'job_output',
  'job_list',
  'job_kill',
  'send_message',
  'list_agents',
  'wait_agent',
]

/** The bridge tools this plugin registers; always visible. */
export const BRIDGE_NAMES = ['find_tool', 'describe_tool', 'use_tool', 'mcp_instructions']

/** Marker that identifies a section this plugin already replaced with a summary. */
export const MCP_SUMMARY_PREFIX = '[抽屉·MCP指令]'

/**
 * The PTC transport. `dsh-tools` collapses a strict `ptc` scope's table to this
 * single name; hiding it would leave the model with nothing callable.
 */
export const ALWAYS_KEEP = ['run_code']

/** Context name used for the manifest, matching the plugin's namespace. */
export const MANIFEST_CONTEXT = 'tool-drawer:catalog'

/** Modes accepted from config. */
export const MODES = ['proxy', 'expand']

/**
 * Split a comma/whitespace separated tool list.
 * @param {unknown} raw - config value.
 * @returns {string[]} unique names, order preserved.
 */
export function parseToolList(raw) {
  if (typeof raw !== 'string') return []
  const seen = new Set()
  const out = []
  for (const part of raw.split(/[\s,，]+/u)) {
    const name = part.trim()
    if (name === '' || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/**
 * Dereference a host-provided volatile setting reference.
 *
 * Before `apply` runs, the host evaluates the plugin's Config schema
 * (`internal/config` waterfall); every field declared `.volatile()` arrives
 * not as a value but as a frozen `{ get() }` reference, and setting-page
 * changes are committed into those references in place. Reading through
 * `get()` on every call is what makes hot changes apply without a restart.
 * Plain values (unit tests, hosts without the schema step) pass through.
 * @param {unknown} value - a config field as mounted by the host.
 * @returns {unknown} the field's current value.
 */
export function pickRef(value) {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function') return value.get()
  return value
}

/**
 * Split tool-list entries into exact names and `prefix*` patterns.
 * @param {readonly string[]} entries - parsed list entries.
 * @returns {{exact: Set<string>, prefixes: string[]}} the two halves.
 */
export function splitCoreEntries(entries) {
  const exact = new Set()
  const prefixes = []
  for (const entry of entries) {
    if (entry.endsWith('*')) {
      const prefix = entry.slice(0, -1)
      if (!prefixes.includes(prefix)) prefixes.push(prefix)
    } else if (!exact.has(entry)) {
      exact.add(entry)
    }
  }
  return { exact, prefixes }
}

/**
 * Parse the `agentRules` config field: a JSON array of match/override rules.
 * Invalid entries are dropped; an invalid document yields no rules.
 * @param {unknown} raw - the config value (a string).
 * @returns {{preset?: string, cwd?: string, core?: string[], exempt: boolean}[]} normalized rules.
 */
export function parseAgentRules(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return []
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const rules = []
  for (const entry of parsed) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue
    const preset = typeof entry.preset === 'string' ? entry.preset.trim() : ''
    const cwd = typeof entry.cwd === 'string' ? entry.cwd.trim() : ''
    if (preset === '' && cwd === '') continue
    const rule = { exempt: entry.exempt === true }
    if (preset !== '') rule.preset = preset
    if (cwd !== '') rule.cwd = cwd
    if (typeof entry.core === 'string') rule.core = parseToolList(entry.core)
    rules.push(rule)
  }
  return rules
}

/**
 * The session header an Agent carries, when it carries one.
 * @param {unknown} agent - Agent or wrapper.
 * @returns {object | undefined} the header, or undefined.
 */
export function agentHeaderOf(agent) {
  if (agent === null || typeof agent !== 'object') return undefined
  const session = agent.session
  if (session === null || typeof session !== 'object') return undefined
  const header = session.header
  return header !== null && typeof header === 'object' ? header : undefined
}

/**
 * Whether a rule's `cwd` prefix matches the Agent's workspace directory.
 * Case-insensitive so a Windows drive letter or folder casing does not matter.
 * @param {string} prefix - the rule's directory prefix.
 * @param {unknown} cwd - the Agent's session cwd.
 * @returns {boolean} true on a prefix match.
 */
export function cwdMatches(prefix, cwd) {
  if (typeof cwd !== 'string' || cwd === '') return false
  return cwd.toLowerCase().startsWith(prefix.toLowerCase())
}

/**
 * The first rule whose matchers all fit the Agent.
 * @param {readonly object[] | undefined} rules - normalized rules.
 * @param {unknown} agent - the Agent to match.
 * @returns {object | undefined} the winning rule, or undefined.
 */
export function matchAgentRule(rules, agent) {
  if (!Array.isArray(rules) || rules.length === 0) return undefined
  const header = agentHeaderOf(agent)
  if (header === undefined) return undefined
  for (const rule of rules) {
    if (rule.preset !== undefined && rule.preset !== header.agentPreset) continue
    if (rule.cwd !== undefined && !cwdMatches(rule.cwd, header.cwd)) continue
    return rule
  }
  return undefined
}

/**
 * The effective config for one Agent: a matching rule may replace the core
 * list; exemption is handled by the caller (it lifts the restriction).
 * @param {{core: Set<string>, corePrefixes: string[], [key: string]: unknown}} config - normalized config.
 * @param {{core?: readonly string[]} | undefined} rule - a matching rule, if any.
 * @returns {object} the config to use for this Agent.
 */
export function applyAgentRule(config, rule) {
  if (rule === undefined || rule.core === undefined) return config
  const split = splitCoreEntries(rule.core)
  return { ...config, core: split.exact, corePrefixes: split.prefixes }
}

/**
 * Normalize the live plugin config.
 * @param {Record<string, unknown>} raw - plugin config as mounted by the profile.
 * @returns {{enabled: boolean, mode: string, core: Set<string>, corePrefixes: string[], rules: object[], maxActive: number, searchLimit: number, mcpInstructions: boolean}}
 */
export function resolveConfig(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const modeRaw = pickRef(source.mode)
  const mode = MODES.includes(modeRaw) ? modeRaw : 'proxy'
  const listed = parseToolList(pickRef(source.coreTools))
  const core = splitCoreEntries(listed.length > 0 ? listed : DEFAULT_CORE)
  const maxActive = Number(pickRef(source.maxActive))
  const searchLimit = Number(pickRef(source.searchLimit))
  return {
    enabled: pickRef(source.enabled) !== false,
    mode,
    core: core.exact,
    corePrefixes: core.prefixes,
    rules: parseAgentRules(pickRef(source.agentRules)),
    maxActive: Number.isFinite(maxActive) ? Math.max(1, Math.min(128, Math.trunc(maxActive))) : 20,
    searchLimit: Number.isFinite(searchLimit) ? Math.max(1, Math.min(20, Math.trunc(searchLimit))) : 6,
    mcpInstructions: pickRef(source.mcpInstructions) !== false,
  }
}

/**
 * Names this scope may see right now.
 * @param {{mode: string, core: Iterable<string>, corePrefixes?: readonly string[]}} config - normalized config.
 * @param {Iterable<string>} active - expanded names (expand mode only).
 * @returns {(name: string) => boolean} membership test.
 */
export function keepPredicate(config, active) {
  const keep = new Set(BRIDGE_NAMES)
  for (const name of ALWAYS_KEEP) keep.add(name)
  for (const name of config.core) keep.add(name)
  if (config.mode === 'expand') for (const name of active) keep.add(name)
  const prefixes = Array.isArray(config.corePrefixes) ? config.corePrefixes : []
  return (name) => keep.has(name) || prefixes.some((prefix) => name.startsWith(prefix))
}

/**
 * Group a tool name for the manifest listing.
 * @param {string} name - tool name.
 * @returns {string} display group.
 */
export function groupOf(name) {
  if (name.startsWith('mcp__')) {
    const server = name.split('__')[1]
    if (server) return `mcp:${server}`
  }
  return '其他'
}

/**
 * Shorten a description to a single readable line.
 * @param {string} text - raw description.
 * @param {number} [max] - maximum characters.
 * @returns {string} trimmed single-line text.
 */
export function oneLine(text, max = 90) {
  const flat = String(text ?? '').replace(/\s+/gu, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1)}…`
}

/**
 * Render the hidden-tool manifest appended to the system prompt.
 *
 * Deliberately names-only: the model gets a compact index and picks the cheapest
 * retrieval step it needs. Naming the routes in cost order is what keeps a
 * hundred tools near a thousand standing tokens — the model calls `use_tool`
 * straight away when it already knows the name, and only searches when it does
 * not.
 *
 * @param {readonly {name: string, description?: string}[]} hidden - tools not currently visible.
 * @param {string} mode - active mode.
 * @param {boolean} [mcpInstructions] - whether MCP instruction texts are offloaded too.
 * @returns {string} manifest text, or '' when nothing is hidden.
 */
export function buildManifest(hidden, mode, mcpInstructions = false) {
  if (!Array.isArray(hidden) || hidden.length === 0) return ''
  const groups = new Map()
  for (const tool of hidden) {
    const group = groupOf(tool.name)
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(tool.name)
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => {
    if (a === '其他') return 1
    if (b === '其他') return -1
    return a.localeCompare(b)
  })
  const lines = []
  lines.push(`[工具抽屉] 另有 ${hidden.length} 个工具没有直接放进工具表，按需取用：`)
  lines.push('· 知道名字和参数：直接 use_tool({ name, arguments }) 执行，不必先查。')
  lines.push('· 知道名字、不确定参数：describe_tool(name) 看参数，再 use_tool。')
  lines.push('· 只知道想做什么：find_tool("关键词") 找名字。')
  if (mode === 'expand') {
    lines.push('· 用过的工具会留在工具表里，之后可以直接调用。')
  }
  if (mcpInstructions) {
    lines.push('· MCP 服务器操作规程也已抽屉化：首次调用某台服务器的 mcp__<服务器>__* 工具前，先用 mcp_instructions("<服务器>") 读全文。')
  }
  lines.push('')
  for (const [group, names] of ordered) {
    lines.push(`${group}（${names.length}）：${names.join('、')}`)
  }
  return lines.join('\n')
}

/**
 * The server name behind a `mcp:<server>` system-prompt section name.
 * dsh-mcp-client registers one section per connected server under exactly this
 * shape; unrelated names (`mcp-resource-servers`, harness sections) get null.
 * @param {unknown} name - the section name.
 * @returns {string | null} the server name, or null when this is not one.
 */
export function mcpServerOfSection(name) {
  if (typeof name !== 'string' || !name.startsWith('mcp:')) return null
  const server = name.slice('mcp:'.length)
  return server === '' ? null : server
}

/**
 * The one-line replacement that stands in for a server's instructions while
 * they sit in the drawer.
 * @param {string} server - MCP server name.
 * @param {number} chars - cached full-text length, so the model sees what it saves.
 * @returns {string} the summary line.
 */
export function buildMcpSummary(server, chars) {
  return (
    `${MCP_SUMMARY_PREFIX} MCP 服务器 ${JSON.stringify(server)} 的操作规程已收进抽屉（全文 ${chars} 字符已缓存）。` +
    `首次调用它的 mcp__${server}__* 工具前，先调 mcp_instructions(${JSON.stringify(server)}) 读取全文，并按规程操作。`
  )
}

/**
 * Whether a section text is already this plugin's summary rather than the
 * server's live instructions.
 * @param {unknown} text - the assembled section text.
 * @returns {boolean} true for a summary this plugin wrote.
 */
export function isMcpSummary(text) {
  return typeof text === 'string' && text.startsWith(MCP_SUMMARY_PREFIX)
}

/**
 * Replace every `mcp:<server>` section's text with a summary, caching the full
 * text for `mcp_instructions`. Sections already carrying a summary are left
 * alone; empty sections have nothing to offload. Reconnected servers deliver
 * fresh full text (summaries never come from the provider), so the cache
 * refreshes itself.
 * @param {readonly {name: string, text: unknown}[]} sections - the assembled sections, mutated in place.
 * @param {Map<string, string>} cache - server name to full instruction text.
 * @returns {number} how many sections were replaced this pass.
 */
export function offloadMcpSections(sections, cache) {
  if (!Array.isArray(sections) || !(cache instanceof Map)) return 0
  let replaced = 0
  for (const section of sections) {
    if (section === null || typeof section !== 'object') continue
    const server = mcpServerOfSection(section.name)
    if (server === null) continue
    const text = typeof section.text === 'string' ? section.text : ''
    if (isMcpSummary(text)) continue
    if (text.trim() === '') continue
    cache.set(server, text)
    section.text = buildMcpSummary(server, text.length)
    replaced += 1
  }
  return replaced
}

/**
 * The corrective note appended when a direct call hits `UNKNOWN_TOOL` on a
 * tool this drawer hides: the model learns the retrieval route from the error
 * itself, without having read the manifest.
 * @param {string} name - the tool the model called directly.
 * @returns {string} the hint text.
 */
export function unknownToolHint(name) {
  return (
    `「${name}」在工具抽屉里，没有直接放进工具表。` +
    `请用 use_tool({ name: "${name}", arguments: { ... } }) 调用；不确定参数就先 describe_tool("${name}")。`
  )
}

/**
 * Whether a tool can run with no arguments at all.
 *
 * `use_tool` uses this to decide what a missing `arguments` means: a tool whose
 * schema requires nothing runs, everything else answers with its parameter
 * schema instead of a guaranteed validation error.
 *
 * @param {{parameters?: unknown}} definition - tool definition.
 * @returns {boolean} true when the schema requires no property.
 */
export function takesNoArguments(definition) {
  const parameters = definition?.parameters
  if (parameters === null || typeof parameters !== 'object') return true
  const required = parameters.required
  return !Array.isArray(required) || required.length === 0
}

/**
 * Rank tools against a natural-language or keyword query.
 *
 * Word-order independent, case insensitive, name hits weigh more than
 * description hits, and a query that matches nothing returns an empty list so
 * the caller can offer a hint instead of a wrong guess.
 *
 * @param {readonly {name: string, description?: string}[]} tools - searchable catalog.
 * @param {string} query - user/model query.
 * @param {number} limit - maximum matches.
 * @returns {{name: string, description: string, score: number}[]} ranked matches.
 */
export function keywordSearch(tools, query, limit) {
  const words = String(query ?? '')
    .toLowerCase()
    .split(/[^a-z0-9_\u4e00-\u9fff]+/u)
    .filter((word) => word.length > 0)
  const bounded = Math.max(1, Math.min(50, Math.trunc(Number(limit) || 6)))
  if (words.length === 0) return []
  const scored = []
  for (const tool of tools) {
    const name = String(tool.name).toLowerCase()
    const description = String(tool.description ?? '').toLowerCase()
    const parts = name.split(/[_\W]+/u).filter(Boolean)
    let score = 0
    for (const word of words) {
      if (name === word) score += 40
      else if (parts.includes(word)) score += 16
      else if (name.includes(word)) score += 10
      if (description.includes(word)) score += 3
    }
    if (score > 0) scored.push({ name: tool.name, description: oneLine(tool.description, 120), score })
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return scored.slice(0, bounded)
}
