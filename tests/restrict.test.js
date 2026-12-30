import test from 'node:test'
import assert from 'node:assert/strict'

import { RESERVED, DrawerScope, denyList } from '../lib/restrict.js'

/**
 * An Agent whose scope records the restrictions installed on it.
 *
 * `restrict()` is the real host contract: it returns a disposer, lands in the
 * Agent's own context, and is intersected with whatever else is installed. The
 * host disposes a restriction effect asynchronously, so `options.asyncDispose`
 * reproduces that shape.
 *
 * @param {{asyncDispose?: boolean}} [options] - disposer timing.
 * @returns {object} the Agent, its install log, and a view of what is active.
 */
function scopedAgent(options = {}) {
  const installed = []
  const agent = {
    id: 'agent',
    ctx: {
      tools: {
        restrict(filter) {
          const record = { deny: [...filter.deny], active: true }
          installed.push(record)
          const undo = () => {
            record.active = false
          }
          return options.asyncDispose === true ? () => Promise.resolve().then(undo) : undo
        },
      },
    },
  }
  return {
    agent,
    installed,
    active: () => installed.filter((record) => record.active).map((record) => record.deny),
  }
}

/**
 * A `tools` service over a fixed catalog.
 * @param {string[]} names - every tool the registry holds.
 */
function fakeTools(names) {
  return {
    getAll: () => names.map((name) => ({ name })),
  }
}

function configFor(overrides = {}) {
  return {
    enabled: true,
    mode: 'proxy',
    core: new Set(['read']),
    corePrefixes: [],
    rules: [],
    maxActive: 20,
    searchLimit: 6,
    ...overrides,
  }
}

/** An Agent carrying a session header, the way the host exposes one. */
function headedAgent(preset, cwd) {
  const base = scopedAgent()
  base.agent.session = { header: { agentPreset: preset, cwd } }
  return base
}

test('denyList keeps the desk, the bridge and the reserved entry out', () => {
  const names = ['read', 'pwsh', 'find_tool', 'describe_tool', 'use_tool', 'run_code', 'mcp__x__y']
  const keep = (name) => ['read', 'find_tool', 'describe_tool', 'use_tool'].includes(name)
  const deny = denyList(names, keep)
  assert.deepEqual(deny, ['mcp__x__y', 'pwsh'])
  assert.ok(!deny.includes('run_code'), 'restrict() refuses the reserved entry')
  assert.ok(RESERVED.includes('run_code'))
})

test('denyList is sorted and skips malformed names', () => {
  assert.deepEqual(denyList(['b', '', 'a', undefined, 'b'], () => false), ['a', 'b'])
})

test('a fresh scope denies everything outside the desk', () => {
  const { agent, active } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh', 'mcp__x__y']), readConfig: () => configFor() })
  scope.refresh(agent)
  assert.deepEqual(active(), [['mcp__x__y', 'pwsh']])
})

test('an unchanged config does not reinstall the restriction', () => {
  const { agent, installed } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  scope.refresh(agent)
  assert.equal(installed.length, 1)
})

test('a changed config replaces the restriction', () => {
  const { agent, active } = scopedAgent()
  let config = configFor()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => config })
  scope.refresh(agent)
  config = configFor({ core: new Set(['read', 'pwsh']) })
  scope.refresh(agent)
  assert.deepEqual(active(), [])
})

test('the master switch lifts the restriction entirely', () => {
  const { agent, active, installed } = scopedAgent()
  let config = configFor()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => config })
  scope.refresh(agent)
  config = configFor({ enabled: false })
  scope.refresh(agent)
  assert.deepEqual(active(), [])
  assert.equal(installed.length, 1)
})

test('expand mode keeps the active names on the desk', () => {
  const { agent, active } = scopedAgent()
  const scope = new DrawerScope({
    tools: fakeTools(['read', 'pwsh', 'mcp__x__y']),
    readConfig: () => configFor({ mode: 'expand' }),
    activeNames: () => ['mcp__x__y'],
  })
  scope.refresh(agent)
  assert.deepEqual(active(), [['pwsh']])
})

test('suspend lifts the restriction and the restore reinstalls it', async () => {
  const { agent, active } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  const restore = await scope.suspend()
  assert.deepEqual(active(), [], 'the nested dispatch resolves the hidden tool')
  assert.equal(scope.liftedCount, 1)
  await restore()
  assert.deepEqual(active(), [['pwsh']])
})

test('suspend waits for an asynchronous teardown', async () => {
  const { agent, active } = scopedAgent({ asyncDispose: true })
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  await scope.suspend()
  assert.deepEqual(active(), [], 'the deny list is gone before the caller dispatches')
})

test('suspend lifts every Agent it restricted, and the restore puts them back', async () => {
  const first = scopedAgent()
  const second = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(first.agent)
  scope.refresh(second.agent)
  const restore = await scope.suspend()
  assert.deepEqual(first.active(), [])
  assert.deepEqual(second.active(), [], 'a dispatch is not tied to one Agent object')
  assert.equal(scope.liftedCount, 2)
  await restore()
  assert.deepEqual(first.active(), [['pwsh']])
  assert.deepEqual(second.active(), [['pwsh']])
})

test('nested dispatches share one lift', async () => {
  const { agent, active } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  const outer = await scope.suspend()
  const inner = await scope.suspend()
  await inner()
  assert.deepEqual(active(), [], 'the inner restore keeps the outer lift open')
  await outer()
  assert.deepEqual(active(), [['pwsh']])
})

test('suspend without a restriction is a no-op', async () => {
  const { agent, installed } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read']), readConfig: () => configFor() })
  scope.refresh(agent)
  const restore = await scope.suspend()
  await restore()
  assert.equal(installed.length, 0)
  assert.deepEqual(scope.agents.size, 1, 'the Agent stays known for later refreshes')
})

test('two wrappers around one Agent share one restriction', () => {
  const { agent, installed } = scopedAgent()
  const wrapper = { id: agent.id, ctx: agent.ctx }
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  scope.refresh(wrapper)
  assert.equal(installed.length, 1, 'the scope context, not the object, decides identity')
})

test('release disposes an asynchronous teardown without throwing', () => {
  const { agent } = scopedAgent({ asyncDispose: true })
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  assert.doesNotThrow(() => scope.release(agent))
  assert.equal(scope.agents.size, 0)
})

test('the catalog keeps a description after the scope stops admitting it', () => {
  const all = [
    { name: 'read', description: 'read a file' },
    { name: 'mcp__x__y', description: 'hidden but described' },
  ]
  let visible = all
  const tools = { getAll: (agent) => (agent === undefined ? all : visible) }
  const scope = new DrawerScope({ tools, readConfig: () => configFor() })
  scope.collect(undefined)
  assert.equal(scope.catalog().length, 2)
  visible = all.slice(0, 1)
  assert.deepEqual(
    scope.catalog().map((definition) => definition.name),
    ['read', 'mcp__x__y'],
  )
})

test('a registry that throws leaves the catalog usable', () => {
  const tools = {
    getAll: () => {
      throw new Error('TOOL_REGISTRY_UNAVAILABLE')
    },
  }
  const scope = new DrawerScope({ tools, readConfig: () => configFor() })
  assert.deepEqual(scope.catalog(), [])
})

test('a failing restrict() is contained', () => {
  const agent = {
    id: 'agent',
    ctx: {
      tools: {
        restrict() {
          throw new Error('not scoped')
        },
      },
    },
  }
  const messages = []
  const scope = new DrawerScope({
    tools: fakeTools(['read', 'pwsh']),
    readConfig: () => configFor(),
    log: (message) => messages.push(message),
  })
  assert.doesNotThrow(() => scope.refresh(agent))
  assert.match(messages.join('\n'), /restrict failed/)
})

test('an Agent without a scoped tools service is left alone', () => {
  const messages = []
  const scope = new DrawerScope({
    tools: fakeTools(['read', 'pwsh']),
    readConfig: () => configFor(),
    log: (message) => messages.push(message),
  })
  assert.doesNotThrow(() => scope.refresh({ id: 'agent' }))
  assert.match(messages.join('\n'), /no scoped tools service/)
})

test('release forgets an Agent that is going away', () => {
  const { agent, active } = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(agent)
  scope.release(agent)
  assert.deepEqual(active(), [])
  assert.equal(scope.agents.size, 0)
})

test('refreshAll refreshes every Agent it has seen', () => {
  const first = scopedAgent()
  const second = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(first.agent)
  scope.refresh(second.agent)
  scope.refreshAll()
  assert.deepEqual(first.active(), [['pwsh']])
  assert.deepEqual(second.active(), [['pwsh']])
})

test('resolves waits for the scope to admit the tool again', async () => {
  let visible = false
  const tools = {
    getAll: () => [],
    get: () => (visible ? { name: 'x' } : undefined),
  }
  const scope = new DrawerScope({ tools, readConfig: () => configFor() })
  const pending = scope.resolves({}, 'x', 500)
  setTimeout(() => {
    visible = true
  }, 20)
  assert.equal(await pending, true)
})

test('resolves gives up on a restriction it cannot lift', async () => {
  const tools = {
    getAll: () => [],
    get: () => undefined,
  }
  const scope = new DrawerScope({ tools, readConfig: () => configFor() })
  const started = Date.now()
  assert.equal(await scope.resolves({}, 'x', 40), false)
  assert.ok(Date.now() - started >= 30, 'the wait is bounded, not skipped')
})

test('resolves admits a PTC program binding visible through getRegistration', async () => {
  const tools = {
    getAll: () => [],
    get: (name) => (name === 'run_code' ? { name: 'run_code' } : undefined),
    getRegistration: (name) => (name === 'mcp__x__y' ? { name: 'mcp__x__y' } : undefined),
  }
  const scope = new DrawerScope({ tools, readConfig: () => configFor() })
  assert.equal(await scope.resolves({}, 'mcp__x__y', 40), true)
})

test('releaseAll lifts every Agent it has seen', () => {
  const first = scopedAgent()
  const second = scopedAgent()
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor() })
  scope.refresh(first.agent)
  scope.refresh(second.agent)
  scope.releaseAll()
  assert.deepEqual(first.active(), [])
  assert.deepEqual(second.active(), [])
  assert.equal(scope.agents.size, 0)
})

test('a matching rule replaces the core list for its Agent only', () => {
  const { agent: matched } = headedAgent('qq-bridge', 'G:\\bots')
  const other = scopedAgent()
  const config = configFor({
    rules: [{ exempt: false, preset: 'qq-bridge', core: ['read', 'pwsh'] }],
  })
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh', 'mcp__x__y']), readConfig: () => config })
  scope.refresh(matched)
  scope.refresh(other.agent)
  // The matched agent keeps only mcp__x__y denied; the other agent keeps the global desk.
  assert.equal(scope.records.size, 2)
  const matchedRecord = [...scope.records.values()].find((record) => record.agent === matched)
  const otherRecord = [...scope.records.values()].find((record) => record.agent === other.agent)
  assert.deepEqual(matchedRecord.deny, ['mcp__x__y'])
  assert.deepEqual(otherRecord.deny, ['mcp__x__y', 'pwsh'])
})

test('an exempt rule lifts the restriction entirely', () => {
  const { agent, installed } = headedAgent('qq-bridge', 'G:\\bots')
  const config = configFor({ rules: [{ exempt: true, preset: 'qq-bridge' }] })
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => config })
  scope.refresh(agent)
  assert.equal(installed.length, 0, 'an exempt Agent never gets a deny list')
  assert.equal(scope.records.size, 0)
})

test('exemption takes effect when the rule appears mid-flight', () => {
  const { agent, active, installed } = headedAgent('qq-bridge', 'G:\\bots')
  let rules = []
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh']), readConfig: () => configFor({ rules }) })
  scope.refresh(agent)
  assert.deepEqual(active(), [['pwsh']])
  rules = [{ exempt: true, preset: 'qq-bridge' }]
  scope.refresh(agent)
  assert.deepEqual(active(), [], 'the installed restriction is lifted')
  assert.equal(installed.length, 1)
})

test('a wildcard core prefix keeps whole tool families', () => {
  const { agent, active } = scopedAgent()
  const config = configFor({ core: new Set(['read']), corePrefixes: ['mcp__x__'] })
  const scope = new DrawerScope({ tools: fakeTools(['read', 'pwsh', 'mcp__x__a', 'mcp__y__b']), readConfig: () => config })
  scope.refresh(agent)
  assert.deepEqual(active(), [['mcp__y__b', 'pwsh']])
})
