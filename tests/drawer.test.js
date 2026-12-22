import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BRIDGE_NAMES,
  DEFAULT_CORE,
  MCP_SUMMARY_PREFIX,
  applyAgentRule,
  buildManifest,
  buildMcpSummary,
  cwdMatches,
  groupOf,
  isMcpSummary,
  keepPredicate,
  keywordSearch,
  mcpServerOfSection,
  matchAgentRule,
  offloadMcpSections,
  oneLine,
  parseAgentRules,
  parseToolList,
  pickRef,
  resolveConfig,
  splitCoreEntries,
  takesNoArguments,
  unknownToolHint,
} from '../lib/drawer.js'

/**
 * A host volatile reference, shaped like the frozen `{ get() }` objects that
 * schemastery's evaluation produces for `.volatile()` fields: read through
 * `get()`, updated in place by the loader's volatile commit.
 * @param {unknown} value - initial value.
 * @returns {{ref: {get: () => unknown}, set: (next: unknown) => void}} the reference and its mutator.
 */
function volatileRef(value) {
  let current = value
  return {
    ref: Object.freeze({ get: () => current }),
    set(next) {
      current = next
    },
  }
}

test('parseToolList splits on commas, spaces and full-width commas', () => {
  assert.deepEqual(parseToolList('read, write   edit，glob'), ['read', 'write', 'edit', 'glob'])
})

test('parseToolList drops empty entries and duplicates', () => {
  assert.deepEqual(parseToolList(' read,, read ,,pwsh '), ['read', 'pwsh'])
})

test('parseToolList tolerates non-strings', () => {
  assert.deepEqual(parseToolList(undefined), [])
  assert.deepEqual(parseToolList(null), [])
  assert.deepEqual(parseToolList(42), [])
})

test('resolveConfig applies shipped defaults', () => {
  const config = resolveConfig({})
  assert.equal(config.enabled, true)
  assert.equal(config.mode, 'proxy')
  assert.equal(config.maxActive, 20)
  assert.equal(config.searchLimit, 6)
  assert.equal(config.mcpInstructions, true)
  assert.deepEqual([...config.core], DEFAULT_CORE)
  assert.deepEqual(config.corePrefixes, [])
  assert.deepEqual(config.rules, [])
})

test('resolveConfig accepts expand mode and a custom core list', () => {
  const config = resolveConfig({ mode: 'expand', coreTools: 'read, use_tool', maxActive: 4, searchLimit: 3 })
  assert.equal(config.mode, 'expand')
  assert.deepEqual([...config.core], ['read', 'use_tool'])
  assert.equal(config.maxActive, 4)
  assert.equal(config.searchLimit, 3)
})

test('resolveConfig falls back to proxy for an unknown mode', () => {
  assert.equal(resolveConfig({ mode: 'whatever' }).mode, 'proxy')
})

test('resolveConfig clamps numbers and honours the master switch', () => {
  assert.equal(resolveConfig({ maxActive: 0 }).maxActive, 1)
  assert.equal(resolveConfig({ maxActive: 9999 }).maxActive, 128)
  assert.equal(resolveConfig({ searchLimit: 0 }).searchLimit, 1)
  assert.equal(resolveConfig({ enabled: false }).enabled, false)
})

test('keepPredicate keeps the desk, the bridge and the PTC transport', () => {
  const keep = keepPredicate(resolveConfig({ coreTools: 'read' }), [])
  assert.equal(keep('read'), true)
  assert.equal(keep('run_code'), true)
  for (const name of BRIDGE_NAMES) assert.equal(keep(name), true)
  assert.equal(keep('mcp__comfy-mcp__run_workflow'), false)
})

test('keepPredicate admits active names only in expand mode', () => {
  const proxy = keepPredicate(resolveConfig({ mode: 'proxy', coreTools: 'read' }), ['foo'])
  assert.equal(proxy('foo'), false)
  const expand = keepPredicate(resolveConfig({ mode: 'expand', coreTools: 'read' }), ['foo'])
  assert.equal(expand('foo'), true)
})

test('groupOf buckets MCP tools by server and everything else together', () => {
  assert.equal(groupOf('mcp__comfy-mcp__run_workflow'), 'mcp:comfy-mcp')
  assert.equal(groupOf('mnemon_recall'), '其他')
})

test('buildManifest is empty when nothing is hidden', () => {
  assert.equal(buildManifest([], 'proxy'), '')
})

test('buildManifest lists names by group with counts and the retrieval routes', () => {
  const text = buildManifest(
    [
      { name: 'mcp__comfy-mcp__run_workflow', description: 'run' },
      { name: 'mcp__comfy-mcp__generate_image', description: 'gen' },
      { name: 'mnemon_recall', description: 'recall' },
    ],
    'proxy',
  )
  assert.match(text, /另有 3 个工具/)
  assert.match(text, /直接 use_tool/, 'a known name needs no lookup first')
  assert.match(text, /describe_tool/)
  assert.match(text, /find_tool/)
  assert.match(text, /mcp:comfy-mcp（2）/)
  assert.match(text, /其他（1）/)
  assert.match(text, /run_workflow/)
})

test('buildManifest mentions the desk behaviour in expand mode', () => {
  const text = buildManifest([{ name: 'a', description: 'x' }], 'expand')
  assert.match(text, /留在工具表里/)
})

test('takesNoArguments reads the required list', () => {
  assert.equal(takesNoArguments({ parameters: { type: 'object' } }), true)
  assert.equal(takesNoArguments({ parameters: { type: 'object', required: [] } }), true)
  assert.equal(takesNoArguments({ parameters: { type: 'object', required: ['file'] } }), false)
  assert.equal(takesNoArguments({}), true)
  assert.equal(takesNoArguments(undefined), true)
})

test('keywordSearch matches name parts and ranks them above description hits', () => {
  const tools = [
    { name: 'mcp__comfy-mcp__run_workflow', description: 'Run a ComfyUI workflow' },
    { name: 'web_search', description: 'workflow research over the web' },
  ]
  const matches = keywordSearch(tools, 'workflow', 5)
  assert.equal(matches.length, 2)
  assert.equal(matches[0].name, 'mcp__comfy-mcp__run_workflow')
})

test('keywordSearch is word-order independent and case insensitive', () => {
  const tools = [{ name: 'mcp__comfy-mcp__generate_image', description: 'Generate an image from a prompt' }]
  assert.equal(keywordSearch(tools, 'IMAGE generate', 5).length, 1)
})

test('keywordSearch respects the limit and returns nothing on a miss', () => {
  const tools = Array.from({ length: 10 }, (_, index) => ({ name: `tool_${index}_image`, description: 'image' }))
  assert.equal(keywordSearch(tools, 'image', 3).length, 3)
  assert.deepEqual(keywordSearch(tools, 'zzz-nothing-here', 3), [])
})

test('keywordSearch rejects an empty query', () => {
  assert.deepEqual(keywordSearch([{ name: 'read', description: 'read a file' }], '   ', 3), [])
})

test('oneLine flattens whitespace and truncates', () => {
  assert.equal(oneLine('  a\n\n b  '), 'a b')
  assert.equal(oneLine('x'.repeat(50), 10).length, 10)
  assert.ok(oneLine('x'.repeat(50), 10).endsWith('…'))
})

test('resolveConfig dereferences host volatile references', () => {
  // The host evaluates the Config schema before apply(); every .volatile()
  // field arrives as a frozen { get() } reference, not a value. Reading them
  // as plain values silently reset every setting to its default.
  const config = resolveConfig({
    enabled: volatileRef(false).ref,
    mode: volatileRef('expand').ref,
    coreTools: volatileRef('read, web_search').ref,
    maxActive: volatileRef(3).ref,
    searchLimit: volatileRef(4).ref,
  })
  assert.equal(config.enabled, false)
  assert.equal(config.mode, 'expand')
  assert.deepEqual([...config.core], ['read', 'web_search'])
  assert.equal(config.maxActive, 3)
  assert.equal(config.searchLimit, 4)
})

test('resolveConfig reads references live on every call', () => {
  // The loader commits a volatile-only change in place, so the next read must
  // observe it without reinstalling the plugin.
  const mode = volatileRef('proxy')
  const core = volatileRef('read')
  const raw = { mode: mode.ref, coreTools: core.ref }
  assert.equal(resolveConfig(raw).mode, 'proxy')
  mode.set('expand')
  core.set('read, pwsh')
  assert.equal(resolveConfig(raw).mode, 'expand')
  assert.deepEqual([...resolveConfig(raw).core], ['read', 'pwsh'])
})

test('resolveConfig tolerates foreign objects without a getter', () => {
  const config = resolveConfig({ coreTools: { nope: true }, mode: { value: 'expand' } })
  assert.equal(config.mode, 'proxy')
  assert.deepEqual([...config.core], DEFAULT_CORE)
})

test('pickRef passes plain values and null through', () => {
  assert.equal(pickRef('expand'), 'expand')
  assert.equal(pickRef(false), false)
  assert.equal(pickRef(undefined), undefined)
  assert.equal(pickRef(null), null)
})

test('resolveConfig reads the MCP instruction toggle with an on-by-default semantics', () => {
  assert.equal(resolveConfig({ mcpInstructions: true }).mcpInstructions, true)
  assert.equal(resolveConfig({ mcpInstructions: false }).mcpInstructions, false)
  assert.equal(resolveConfig({}).mcpInstructions, true, 'missing means the shipped default')
  const toggle = volatileRef(true)
  assert.equal(resolveConfig({ mcpInstructions: toggle.ref }).mcpInstructions, true)
  toggle.set(false)
  assert.equal(resolveConfig({ mcpInstructions: toggle.ref }).mcpInstructions, false)
})

test('mcpServerOfSection recognises only mcp:<server> section names', () => {
  assert.equal(mcpServerOfSection('mcp:comfy-mcp'), 'comfy-mcp')
  assert.equal(mcpServerOfSection('mcp-resource-servers'), null)
  assert.equal(mcpServerOfSection('mcp:'), null)
  assert.equal(mcpServerOfSection('harness'), null)
  assert.equal(mcpServerOfSection(42), null)
})

test('buildMcpSummary points at the retrieval tool and is recognisable', () => {
  const summary = buildMcpSummary('comfy-mcp', 12345)
  assert.ok(summary.startsWith(MCP_SUMMARY_PREFIX))
  assert.match(summary, /mcp_instructions\("comfy-mcp"\)/)
  assert.match(summary, /12345/)
  assert.equal(isMcpSummary(summary), true)
  assert.equal(isMcpSummary('### MCP server: comfy-mcp'), false)
  assert.equal(isMcpSummary(undefined), false)
})

test('offloadMcpSections caches full texts and replaces sections with summaries', () => {
  const cache = new Map()
  const sections = [
    { name: 'mcp:comfy-mcp', text: 'full comfy rules' },
    { name: 'mcp:blender', text: 'blender rules' },
    { name: 'mcp-resource-servers', text: 'resource tools notice' },
    { name: 'mcp:empty', text: '   ' },
  ]
  assert.equal(offloadMcpSections(sections, cache), 2)
  assert.equal(cache.get('comfy-mcp'), 'full comfy rules')
  assert.match(sections[0].text, /^\[抽屉·MCP指令\]/)
  assert.equal(sections[2].text, 'resource tools notice')
  assert.equal(sections[3].text, '   ', 'an empty section has nothing to offload')
})

test('offloadMcpSections leaves summaries alone and refreshes changed instructions', () => {
  const cache = new Map([['comfy-mcp', 'old rules']])
  const summary = buildMcpSummary('comfy-mcp', 9)
  const sections = [{ name: 'mcp:comfy-mcp', text: summary }]
  assert.equal(offloadMcpSections(sections, cache), 0)
  assert.equal(sections[0].text, summary)
  // A reconnect delivers fresh instructions; the cache must follow.
  sections[0].text = 'new rules after reconnect'
  assert.equal(offloadMcpSections(sections, cache), 1)
  assert.equal(cache.get('comfy-mcp'), 'new rules after reconnect')
})

test('buildManifest mentions the MCP instruction drawer when enabled', () => {
  const plain = buildManifest([{ name: 'a', description: 'x' }], 'proxy')
  assert.ok(!plain.includes('mcp_instructions'))
  const offloaded = buildManifest([{ name: 'a', description: 'x' }], 'proxy', true)
  assert.match(offloaded, /mcp_instructions/)
})

test('splitCoreEntries separates exact names from prefix patterns', () => {
  const split = splitCoreEntries(['read', 'mcp__comfy-mcp__*', 'mcp__blender__*', 'read'])
  assert.deepEqual([...split.exact], ['read'])
  assert.deepEqual(split.prefixes, ['mcp__comfy-mcp__', 'mcp__blender__'])
})

test('resolveConfig keeps wildcard entries as prefixes', () => {
  const config = resolveConfig({ coreTools: 'read, mcp__comfy-mcp__*' })
  assert.deepEqual([...config.core], ['read'])
  assert.deepEqual(config.corePrefixes, ['mcp__comfy-mcp__'])
})

test('keepPredicate admits prefix matches next to exact names', () => {
  const keep = keepPredicate(resolveConfig({ coreTools: 'read, mcp__comfy-mcp__*' }), [])
  assert.equal(keep('read'), true)
  assert.equal(keep('mcp__comfy-mcp__generate_image'), true)
  assert.equal(keep('mcp__comfy-mcp'), false, 'the prefix itself is not a tool')
  assert.equal(keep('mcp__blender__anything'), false)
})

test('parseAgentRules accepts well-formed entries and drops the rest', () => {
  const rules = parseAgentRules(
    JSON.stringify([
      { preset: 'qq-bridge', core: 'mcp__qq__*' },
      { cwd: 'G:\\work\\bot', exempt: true },
      { preset: '  ' },
      'nonsense',
      { preset: 'x', exempt: 'yes' },
    ]),
  )
  assert.equal(rules.length, 3)
  assert.deepEqual(rules[0], { exempt: false, preset: 'qq-bridge', core: ['mcp__qq__*'] })
  assert.deepEqual(rules[1], { exempt: true, cwd: 'G:\\work\\bot' })
  assert.equal(rules[2].exempt, false, 'a non-boolean exempt is not an exemption')
})

test('parseAgentRules reads a broken document as no rules', () => {
  assert.deepEqual(parseAgentRules('{not json'), [])
  assert.deepEqual(parseAgentRules('{"preset": "x"}'), [])
  assert.deepEqual(parseAgentRules(''), [])
  assert.deepEqual(parseAgentRules(undefined), [])
})

test('matchAgentRule picks the first rule whose matchers all fit', () => {
  const rules = parseAgentRules(
    JSON.stringify([
      { cwd: 'G:\\Other', core: 'read' },
      { preset: 'qq-bridge', exempt: true },
    ]),
  )
  const agent = { session: { header: { agentPreset: 'qq-bridge', cwd: 'G:\\Work\\qq' } } }
  assert.equal(matchAgentRule(rules, agent).preset, 'qq-bridge')
  const other = { session: { header: { agentPreset: 'main', cwd: 'G:\\Elsewhere' } } }
  assert.equal(matchAgentRule(rules, other), undefined)
  assert.equal(matchAgentRule(rules, { id: 'no-session' }), undefined)
})

test('cwdMatches is a case-insensitive prefix test', () => {
  assert.equal(cwdMatches('g:\\work\\qq', 'G:\\Work\\QQ\\session'), true)
  assert.equal(cwdMatches('G:\\Work', 'G:\\Workspace'), true, 'prefix, not path segment')
  assert.equal(cwdMatches('G:\\Work', undefined), false)
})

test('applyAgentRule swaps the core list only when a rule carries one', () => {
  const config = resolveConfig({ coreTools: 'read' })
  assert.equal(applyAgentRule(config, undefined), config)
  assert.equal(applyAgentRule(config, { exempt: true }), config)
  const overridden = applyAgentRule(config, { core: ['write', 'mcp__x__*'] })
  assert.deepEqual([...overridden.core], ['write'])
  assert.deepEqual(overridden.corePrefixes, ['mcp__x__'])
})

test('unknownToolHint names the tool and the retrieval route', () => {
  const hint = unknownToolHint('mcp__comfy-mcp__generate_image')
  assert.match(hint, /mcp__comfy-mcp__generate_image/)
  assert.match(hint, /use_tool/)
  assert.match(hint, /describe_tool/)
})
