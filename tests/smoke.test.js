import test from 'node:test'
import assert from 'node:assert/strict'

import { Config, apply } from '../lib/index.js'

/**
 * The host rejects a tool value that is not lossless JSON. `JSON.stringify`
 * silently drops `undefined` keys, so this walks the tree and fails loudly
 * instead — exactly the check that caught the first serve bug.
 */
function assertLossless(value, path = '$') {
  if (value === undefined) assert.fail(`${path} is undefined`)
  if (typeof value === 'function') assert.fail(`${path} is a function`)
  if (typeof value === 'number' && !Number.isFinite(value)) assert.fail(`${path} is not finite`)
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) assertLossless(child, `${path}.${key}`)
  if (Array.isArray(value)) value.forEach((child, index) => assertLossless(child, `${path}[${index}]`))
}

function catalog() {
  return [
    { name: 'read', description: 'read a file', parameters: { type: 'object' } },
    { name: 'run_code', description: 'run a program', parameters: { type: 'object' } },
    { name: 'mcp__comfy-mcp__run_workflow', description: 'Run a ComfyUI workflow', parameters: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] } },
    { name: 'mcp__comfy-mcp__generate_image', description: 'Generate an image from a prompt', parameters: { type: 'object' } },
    { name: 'web_search', description: 'Search the web', parameters: { type: 'object' } },
  ]
}

/**
 * A host standing in for DSH 0.3: `ctx.tools.getAll()` answers the unscoped
 * registry view, a created Agent carries its own `restrict()` in its context,
 * and the system prompt takes a registered runtime context.
 */
function harness(options = {}) {
  const base = catalog()
  const registered = new Map()
  const listeners = new Map()
  const executed = []
  const contexts = new Map()
  const denied = new WeakMap()
  const effects = []

  const tools = {
    getAll(agent) {
      const list = [...base, ...registered.values()]
      if (agent === undefined) return list
      const skip = denied.get(agent)
      return skip === undefined ? list : list.filter((definition) => !skip.has(definition.name))
    },
    get(name, agent) {
      return this.getAll(agent).find((definition) => definition.name === name)
    },
    register(definition) {
      if (registered.has(definition.name)) throw new Error(`duplicate tool "${definition.name}"`)
      registered.set(definition.name, definition)
      return () => registered.delete(definition.name)
    },
    async execute(input) {
      executed.push(input)
      const call = input.calls[0]
      return {
        results: [
          {
            callId: call.id,
            result: {
              isError: false,
              value: { ok: true },
              content: [{ type: 'text', text: `ran ${call.name}` }],
            },
          },
        ],
        additionalContexts: [],
        concluded: false,
      }
    },
  }

  const ctx = {
    tools,
    systemPrompt: {
      context(definition) {
        contexts.set(definition.name, definition)
        return () => contexts.delete(definition.name)
      },
    },
    logger: { debug() {}, warn() {} },
    on(name, handler) {
      listeners.set(name, handler)
      return () => listeners.delete(name)
    },
    effect(fn) {
      const dispose = fn()
      const once = () => {
        if (typeof dispose === 'function') dispose()
      }
      effects.push(once)
      return once
    },
  }
  apply(ctx, options.config ?? {})

  /** Mint an Agent whose scope honours `restrict()` and reports its own view. */
  function agent(header) {
    const skip = new Set()
    const created = {
      id: 'agent',
      ctx: {
        tools: {
          restrict(filter) {
            const added = filter.deny.filter((name) => !skip.has(name))
            for (const name of filter.deny) skip.add(name)
            return () => {
              for (const name of added) skip.delete(name)
            }
          },
        },
      },
    }
    if (header !== undefined) created.session = { header }
    denied.set(created, skip)
    return created
  }

  function emit(name, payload) {
    const handler = listeners.get(name)
    return handler === undefined ? undefined : handler(payload, () => {})
  }

  function names(agent) {
    return tools.getAll(agent).map((definition) => definition.name).sort()
  }

  /** Unload the plugin the way Cordis does: run every registered effect disposer. */
  function unload() {
    for (const dispose of effects.splice(0)) dispose()
  }

  return { registered, listeners, executed, contexts, tools, agent, emit, names, unload }
}

const exec = (extra = {}) => ({
  callId: 'call-1',
  name: 'x',
  arguments: {},
  signal: new AbortController().signal,
  agent: { id: 'agent' },
  ...extra,
})

/** The desk a default-profile Agent should end up with. */
const DESK = ['describe_tool', 'find_tool', 'mcp_instructions', 'read', 'run_code', 'use_tool']

test('every bridge tool registers', () => {
  const { registered } = harness()
  assert.deepEqual([...registered.keys()].sort(), ['describe_tool', 'find_tool', 'mcp_instructions', 'use_tool'])
})

test('a created Agent only sees the desk', () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.deepEqual(host.names(agent), DESK)
  assert.equal(host.tools.getAll().length, catalog().length + 4, 'the unscoped view keeps every tool')
})

test('find_tool still finds what the scope no longer admits', async () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const value = await host.registered.get('find_tool').execute({ query: 'comfy workflow' }, exec({ agent }))
  assertLossless(value)
  assert.equal(value.mode, 'proxy')
  assert.equal(value.matches[0].name, 'mcp__comfy-mcp__run_workflow')
  assert.equal(value.hint, undefined)
})

test('find_tool reports a miss with a lossless hint', async () => {
  const { registered } = harness()
  const value = await registered.get('find_tool').execute({ query: 'zzz-nothing' }, exec())
  assertLossless(value)
  assert.deepEqual(value.matches, [])
  assert.match(value.hint, /没有找到/)
})

test('find_tool never offers core or bridge tools', async () => {
  const { registered } = harness()
  const value = await registered.get('find_tool').execute({ query: 'read' }, exec())
  assert.ok(value.matches.every((match) => match.name !== 'read'))
})

test('describe_tool returns the parameter schema', async () => {
  const { registered } = harness()
  const value = await registered.get('describe_tool').execute({ name: 'mcp__comfy-mcp__run_workflow' }, exec())
  assertLossless(value)
  assert.match(value.parameters, /file/)
})

test('describe_tool reports an unknown name without throwing', async () => {
  const { registered } = harness()
  const value = await registered.get('describe_tool').execute({ name: 'nope' }, exec())
  assertLossless(value)
  assert.equal(value.isError, true)
  assert.match(value.text, /没有这个工具/)
})

test('use_tool reaches a hidden tool and restores the restriction', async () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.ok(!host.names(agent).includes('mcp__comfy-mcp__generate_image'))

  const value = await host.registered
    .get('use_tool')
    .execute({ name: 'mcp__comfy-mcp__generate_image', arguments: { prompt: 'cat' } }, exec({ agent }))
  assertLossless(value)
  assert.equal(value.isError, false)
  assert.match(value.text, /ran mcp__comfy-mcp__generate_image/)

  const input = host.executed[0]
  assert.equal(input.agent, agent)
  assert.equal(input.toolSet, undefined, '0.3 resolves through the scope, not a passed-in set')
  assert.equal(input.toolStep, undefined, 'a hidden tool is not part of the step declarations')
  assert.deepEqual(JSON.parse(input.calls[0].arguments), { prompt: 'cat' })

  assert.deepEqual(host.names(agent), DESK, 'the drawer closes again after the dispatch')
})

test('use_tool without arguments answers with the parameter schema', async () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const value = await host.registered.get('use_tool').execute({ name: 'mcp__comfy-mcp__run_workflow' }, exec({ agent }))
  assertLossless(value)
  assert.equal(value.preview, true)
  assert.equal(value.tool, 'mcp__comfy-mcp__run_workflow')
  assert.match(value.parameters, /file/)
  assert.match(value.description, /ComfyUI workflow/)
  assert.equal(host.executed.length, 0, 'a preview never dispatches')
})

test('use_tool runs a tool that needs no arguments', async () => {
  const host = harness()
  const value = await host.registered.get('use_tool').execute({ name: 'mcp__comfy-mcp__generate_image' }, exec())
  assert.equal(value.preview, undefined)
  assert.equal(host.executed.length, 1)
  assert.deepEqual(JSON.parse(host.executed[0].calls[0].arguments), {})
})

test('use_tool refuses bridge tools and unknown names', async () => {
  const { registered } = harness()
  await assert.rejects(() => registered.get('use_tool').execute({ name: 'find_tool' }, exec()), /桥接工具/)
  await assert.rejects(() => registered.get('use_tool').execute({ name: 'nope' }, exec()), /没有这个工具/)
})

test('use_tool surfaces a dispatch failure and restores the restriction', async () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  host.tools.execute = async () => {
    throw new Error('boom')
  }
  const value = await host.registered.get('use_tool').execute({ name: 'web_search' }, exec({ agent }))
  assertLossless(value)
  assert.equal(value.isError, true)
  assert.match(value.text, /boom/)
  assert.deepEqual(host.names(agent), DESK)
})

test('the drawer note lists this Agent drawer', () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const note = host.contexts.get('tool-drawer:catalog')
  assert.equal(typeof note.text, 'function')
  const text = note.text({ scope: agent })
  assert.match(text, /工具抽屉/)
  assert.match(text, /run_workflow/)
  assert.ok(!text.includes('run_code'), 'the reserved entry is never advertised as hidden')
  assert.equal(note.order, 300)
  assert.equal(note.required, true)
})

test('the drawer note is empty when nothing is hidden', () => {
  const host = harness({ config: { enabled: false } })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.equal(host.contexts.get('tool-drawer:catalog').text({ scope: agent }), '')
})

test('the master switch suppresses the restriction entirely', async () => {
  const host = harness({ config: { enabled: false } })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.deepEqual(host.names(agent), [...catalog().map((definition) => definition.name), 'describe_tool', 'find_tool', 'mcp_instructions', 'use_tool'].sort())
  const value = await host.registered.get('find_tool').execute({ query: 'comfy' }, exec({ agent }))
  assert.equal(value.mode, 'proxy')
})

test('a saved setting lands on the next refresh', () => {
  const config = { coreTools: 'read' }
  const host = harness({ config })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.ok(!host.names(agent).includes('web_search'))
  config.coreTools = 'read, web_search'
  host.emit('agent/pre-step', { agent })
  assert.ok(host.names(agent).includes('web_search'), 'a saved change is picked up without a remount')
})

test('expand mode puts a searched tool on the desk', async () => {
  const host = harness({ config: { mode: 'expand' } })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const found = await host.registered.get('find_tool').execute({ query: 'comfy workflow' }, exec({ agent }))
  const visible = host.names(agent)
  for (const match of found.matches) {
    assert.ok(visible.includes(match.name), `${match.name} moved onto the desk`)
  }
  assert.ok(!visible.includes('web_search'), 'a tool nobody searched for stays in the drawer')
})

test('a disposed Agent is forgotten', () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  host.emit('agent/disposed', { agent })
  assert.deepEqual(host.names(agent), [...catalog().map((definition) => definition.name), 'describe_tool', 'find_tool', 'mcp_instructions', 'use_tool'].sort())
})

test('unloading the plugin lifts every restriction it installed', () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.deepEqual(host.names(agent), DESK)
  host.unload()
  assert.deepEqual(host.names(agent), catalog().map((definition) => definition.name).sort())
})

test('a host-evaluated config still drives the drawer', () => {
  // `internal/config` makes the host evaluate the Config schema before apply();
  // every .volatile() field then arrives as a frozen `{ get() }` reference.
  // Reproducing that shape end to end is the regression guard for issue #1:
  // reading the references as plain values silently restored every default.
  const evaluated = Config({
    enabled: true,
    mode: 'expand',
    coreTools: 'read, web_search',
    maxActive: 2,
    searchLimit: 2,
  })
  const host = harness({ config: evaluated })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const visible = host.names(agent)
  assert.ok(visible.includes('read'))
  assert.ok(visible.includes('web_search'))
  assert.ok(!visible.includes('mcp__comfy-mcp__run_workflow'))
})

test('a host-evaluated config can turn the drawer off', () => {
  const evaluated = Config({ enabled: false })
  const host = harness({ config: evaluated })
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.equal(host.names(agent).length, catalog().length + 4)
})

/** Drive the assembly waterfall the way the host does: listener(assembly, context, next). */
function assemble(host, sections) {
  const handler = host.listeners.get('system-prompt/assemble')
  assert.ok(handler, 'the plugin listens on system-prompt/assemble')
  return handler({ sections }, {}, async () => ({ sections }))
}

test('mcp_instructions lists cached servers and reports a miss', async () => {
  const off = harness({ config: { mcpInstructions: false } })
  const offValue = await off.registered.get('mcp_instructions').execute({}, exec())
  assert.match(offValue.text, /未开启/)
  const { registered } = harness()
  const miss = await registered.get('mcp_instructions').execute({ server: 'nope' }, exec())
  assert.equal(miss.isError, true)
  assert.match(miss.text, /没有缓存/)
  const empty = await registered.get('mcp_instructions').execute({}, exec())
  assert.match(empty.text, /还没有缓存/)
})

test('the assembly waterfall offloads MCP instruction sections when enabled', async () => {
  const host = harness({ config: { mcpInstructions: true } })
  const sections = [
    { name: 'mcp:comfy-mcp', text: '### MCP server: comfy-mcp\n\nLong routing rules.' },
    { name: 'mcp:blender', text: 'Blender rules.' },
    { name: 'mcp-resource-servers', text: 'Use list_mcp_resources …' },
    { name: 'harness', text: 'base prompt' },
  ]
  const result = await assemble(host, sections)
  assert.match(result.sections[0].text, /^\[抽屉·MCP指令\]/)
  assert.match(result.sections[0].text, /mcp_instructions\("comfy-mcp"\)/)
  assert.match(result.sections[1].text, /^\[抽屉·MCP指令\]/)
  assert.equal(result.sections[2].text, 'Use list_mcp_resources …', 'the resource-servers section is not an mcp:<server> section')
  assert.equal(result.sections[3].text, 'base prompt', 'other sections pass through')

  const listing = await host.registered.get('mcp_instructions').execute({}, exec())
  assert.match(listing.text, /blender/)
  assert.match(listing.text, /comfy-mcp/)
  const full = await host.registered.get('mcp_instructions').execute({ server: 'comfy-mcp' }, exec())
  assert.match(full.text, /Long routing rules\./)

  // A second pass sees summaries, not fresh instructions: they stay summaries
  // and the cache is untouched.
  const again = await assemble(host, result.sections)
  assert.equal(again.sections[0].text, result.sections[0].text)
})

test('the offload respects a live toggle and leaves sections alone when off', async () => {
  const mcp = { get: () => false }
  const host = harness({ config: { mcpInstructions: mcp } })
  const off = await assemble(host, [{ name: 'mcp:blender', text: 'Blender rules.' }])
  assert.equal(off.sections[0].text, 'Blender rules.')
  mcp.get = () => true
  const on = await assemble(host, off.sections)
  assert.match(on.sections[0].text, /^\[抽屉·MCP指令\]/)
})

test('a preset rule gives one agent its own desk', () => {
  const host = harness({
    config: { agentRules: JSON.stringify([{ preset: 'qq', core: 'read, mcp__comfy-mcp__*' }]) },
  })
  const qq = host.agent({ agentPreset: 'qq', cwd: 'G:\\bots' })
  const main = host.agent({ agentPreset: 'main', cwd: 'G:\\main' })
  host.emit('agent/created', { agent: qq })
  host.emit('agent/created', { agent: main })
  const qqNames = host.names(qq)
  assert.ok(qqNames.includes('mcp__comfy-mcp__generate_image'), 'the wildcard keeps the whole server')
  assert.ok(qqNames.includes('read'))
  assert.ok(!qqNames.includes('web_search'), 'the rule list replaces, it does not add to, the global core')
  const mainNames = host.names(main)
  assert.ok(!mainNames.includes('mcp__comfy-mcp__generate_image'), 'other agents keep the global desk')
})

test('an exempt rule leaves the agent with the stock table and an empty note', () => {
  const host = harness({ config: { agentRules: JSON.stringify([{ preset: 'qq', exempt: true }]) } })
  const qq = host.agent({ agentPreset: 'qq', cwd: 'G:\\bots' })
  host.emit('agent/created', { agent: qq })
  assert.deepEqual(
    host.names(qq),
    [...catalog().map((definition) => definition.name), 'describe_tool', 'find_tool', 'mcp_instructions', 'use_tool'].sort(),
  )
  assert.equal(host.contexts.get('tool-drawer:catalog').text({ scope: qq }), '')
})

/** Drive the post-execute waterfall the way the host does: listener(exec, result, next). */
function postExecute(host, exec, result) {
  const handler = host.listeners.get('tools/post-execute')
  assert.ok(handler, 'the plugin listens on tools/post-execute')
  return handler(exec, result, async () => ({ kind: 'accept' }))
}

test('a direct call to a hidden tool gets the retrieval hint', async () => {
  const host = harness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const decision = await postExecute(host, { agent }, {
    isError: true,
    error: { message: 'unknown tool "mcp__comfy-mcp__generate_image"; tools you can call directly: read' },
    content: [{ type: 'text', text: 'unknown tool "mcp__comfy-mcp__generate_image"' }],
  })
  assert.equal(decision.kind, 'accept')
  const text = decision.content.map((block) => block.text).join('\n')
  assert.match(text, /use_tool/)
  assert.match(text, /mcp__comfy-mcp__generate_image/)
  assert.match(text, /describe_tool/)
})

test('the hint skips other errors and names the registry does not know', async () => {
  const host = harness()
  const plain = { isError: false, content: [{ type: 'text', text: 'fine' }] }
  const accepted = await postExecute(host, {}, plain)
  assert.equal(accepted.kind, 'accept')
  assert.equal(accepted.content, undefined, 'an untouched decision passes through')
  const other = await postExecute(host, {}, {
    isError: true,
    error: { message: 'unknown tool "totally_absent"' },
    content: [],
  })
  assert.equal(other.content, undefined, 'a name outside the catalog stays untouched')
})

/**
 * A host standing in for DSH 0.4 with a PTC root: the root only answers
 * `get('run_code')` and `getAll(agent)` returns the program entry. Other tools
 * are visible registrations, dispatched by the root's staged pipeline after
 * the drawer lifts its deny.
 */
function ptcHarness() {
  const hiddenName = 'mcp__comfy-mcp__generate_image'
  const base = catalog()
  const bridge = new Map()
  const listeners = new Map()
  const executed = []
  let inFlight = 0
  let peakInFlight = 0
  const denied = new WeakMap()
  const all = () => [...base, ...bridge.values()]
  const visibleFor = (agent) => {
    const skip = denied.get(agent)
    const list = all()
    return skip === undefined ? list : list.filter((definition) => !skip.has(definition.name))
  }
  const tools = {
    getAll(agent) {
      return agent === undefined ? all() : [{ name: 'run_code' }]
    },
    get(name, agent) {
      if (agent === undefined) return all().find((definition) => definition.name === name)
      return name === 'run_code' ? { name: 'run_code' } : undefined
    },
    getRegistration(name, agent) {
      return visibleFor(agent).find((definition) => definition.name === name)
    },
    register(definition) {
      bridge.set(definition.name, definition)
      return () => bridge.delete(definition.name)
    },
    selectRoot(agent) {
      return {
        pipeline: {
          async prepare(input) {
            const definition = visibleFor(input.agent).find((entry) => entry.name === input.name)
            if (definition === undefined) {
              return { kind: 'final-result', exec: input, result: { isError: true, content: [{ type: 'text', text: `unknown tool ${input.name}` }] } }
            }
            return { kind: 'dispatch', exec: { ...input, definition } }
          },
          async dispatch(exec) {
            inFlight += 1
            if (inFlight > peakInFlight) peakInFlight = inFlight
            executed.push({ callId: exec.callId, name: exec.name, arguments: exec.arguments, agent: exec.agent })
            // A real dispatch evaluates a program in the PTC runtime; give an
            // overlapping call time to collide if nothing serializes them.
            await new Promise((resolve) => setTimeout(resolve, 5))
            inFlight -= 1
            return {
              kind: 'post-result',
              result: { isError: false, content: [{ type: 'text', text: `ran ${exec.name} with ${JSON.stringify(exec.arguments)}` }] },
            }
          },
          async complete(_exec, outcome) {
            return outcome.result
          },
        },
      }
    },
    async execute() {
      throw new Error('a PTC binding must be dispatched through its root pipeline, not ctx.tools.execute')
    },
  }
  const ctx = {
    tools,
    systemPrompt: { context() { return () => {} } },
    logger: { debug() {}, warn() {} },
    on(name, handler) {
      listeners.set(name, handler)
      return () => listeners.delete(name)
    },
    effect(fn) {
      const dispose = fn()
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    },
  }
  apply(ctx, { config: { coreTools: 'read' } })
  function agent() {
    const skip = new Set()
    const created = {
      id: 'agent',
      ctx: {
        tools: {
          restrict(filter) {
            const added = filter.deny.filter((name) => !skip.has(name))
            for (const name of filter.deny) skip.add(name)
            return () => {
              for (const name of added) skip.delete(name)
            }
          },
        },
      },
    }
    denied.set(created, skip)
    return created
  }
  function emit(name, payload) {
    const handler = listeners.get(name)
    return handler === undefined ? undefined : handler(payload, () => {})
  }
  return { registered: bridge, tools, agent, emit, executed, peak: () => peakInFlight }
}

test('use_tool dispatches a PTC program binding through the root pipeline and restores the drawer', async () => {
  const host = ptcHarness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  assert.equal(host.tools.getRegistration('mcp__comfy-mcp__generate_image', agent), undefined, 'hidden while the drawer is closed')

  const value = await host.registered
    .get('use_tool')
    .execute({ name: 'mcp__comfy-mcp__generate_image', arguments: { prompt: 'cat' } }, exec({ agent }))
  assertLossless(value)
  assert.equal(value.isError, false)
  assert.match(value.text, /mcp__comfy-mcp__generate_image/)
  assert.match(value.text, /cat/)

  assert.equal(host.executed.length, 1)
  const call = host.executed[0]
  assert.equal(call.agent, agent)
  assert.equal(call.name, 'mcp__comfy-mcp__generate_image')
  assert.deepEqual(call.arguments, { prompt: 'cat' })
  assert.equal(host.tools.getRegistration('mcp__comfy-mcp__generate_image', agent), undefined, 'the drawer closes again after the dispatch')
})

test('concurrent use_tool calls queue behind one PTC runtime slot', async () => {
  const host = ptcHarness()
  const agent = host.agent()
  host.emit('agent/created', { agent })
  const bridge = host.registered.get('use_tool')
  const call = (prompt) =>
    bridge.execute({ name: 'mcp__comfy-mcp__generate_image', arguments: { prompt } }, exec({ agent }))
  const [first, second] = await Promise.all([call('a'), call('b')])
  assert.equal(first.isError, false)
  assert.equal(second.isError, false)
  assert.match(first.text, /ran mcp__comfy-mcp__generate_image with {"prompt":"a"}/)
  assert.match(second.text, /ran mcp__comfy-mcp__generate_image with {"prompt":"b"}/)
  assert.equal(host.executed.length, 2)
  assert.equal(host.peak(), 1, 'the persistent PTC runtime never sees two dispatches at once')
})
