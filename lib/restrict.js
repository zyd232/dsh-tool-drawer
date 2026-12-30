/**
 * dsh-tool-drawer — per-Agent scope restrictions.
 *
 * DSH 0.3 resolves each model step's tool table from the root registry as the
 * Agent sees it (`ToolStep.capture(ctx.tools, agent)`), and the same view admits
 * execution: a call the step did not declare fails as `UNKNOWN_TOOL`. A scope's
 * own `ctx.tools.restrict({ deny })` is therefore the one seam that shrinks the
 * table without also making a tool unreachable — and the drawer lifts it around
 * its own `use_tool` dispatch, so a hidden tool stays callable through the
 * bridge while it stays out of the model's table.
 *
 * This module owns that state: it keeps the deny list current from the live
 * config, remembers every definition it has seen (the search index survives
 * hiding), and suspends/resumes the restrictions for a nested dispatch.
 *
 * Records are keyed by the Agent's scope CONTEXT, not by the Agent object: the
 * same Agent reaches these callbacks through more than one wrapper (created,
 * per-step, and the execution context), and object identity is not preserved.
 * Lifting is not keyed at all — one dispatch lifts every restriction this
 * instance installed, depth-counted, because a table already captured for a
 * step cannot change and re-application follows the dispatch.
 *
 * @module dsh-tool-drawer/restrict
 */
import { applyAgentRule, keepPredicate, matchAgentRule } from './drawer.js'

/**
 * The PTC program entry. `restrict()` refuses to name it, and hiding it would
 * leave a program-only step with nothing callable.
 */
export const RESERVED = ['run_code']

/**
 * The names a scope must deny to leave exactly the kept set callable.
 *
 * `deny` is intersected by the host, so listing a name the Agent does not have
 * yet is harmless; listing the kept set or a reserved name is not, and is
 * skipped here.
 *
 * @param {Iterable<string>} names - every tool name the drawer knows about.
 * @param {(name: string) => boolean} keep - names that stay directly callable.
 * @param {readonly string[]} [reserved] - names the host refuses to restrict.
 * @returns {string[]} the deny list, sorted so it compares by value.
 */
export function denyList(names, keep, reserved = RESERVED) {
  const seen = new Set()
  const denied = []
  for (const name of names) {
    if (typeof name !== 'string' || name === '') continue
    if (reserved.includes(name)) continue
    if (keep(name)) continue
    if (seen.has(name)) continue
    seen.add(name)
    denied.push(name)
  }
  return denied.sort()
}

/**
 * The stable identity of one Agent's tool scope.
 *
 * Two wrappers around one Agent share its scoped context, so the context is the
 * only key that dedupes them; an Agent without one falls back to itself.
 *
 * @param {unknown} agent - Agent or wrapper.
 * @returns {object} the map key.
 */
export function identityOf(agent) {
  if (agent === null || typeof agent !== 'object') return agent
  const scoped = agent.ctx
  return scoped === null || typeof scoped !== 'object' ? agent : scoped
}

/**
 * Install one deny list in an Agent's scope.
 * @param {object} agent - Agent whose context carries the restriction.
 * @param {string[]} deny - names to hide.
 * @param {object} scope - owning {@link DrawerScope}, for logging.
 * @returns {unknown} the host disposer, or undefined when nothing was installed.
 */
function install(agent, deny, scope) {
  const scoped = agent !== null && typeof agent === 'object' ? agent.ctx?.tools : undefined
  if (scoped === null || scoped === undefined || typeof scoped.restrict !== 'function') {
    scope.log('no scoped tools service; the drawer cannot hide anything for this Agent')
    return undefined
  }
  try {
    return scoped.restrict({ deny })
  } catch (error) {
    scope.log(`restrict failed (${String(error)})`)
    return undefined
  }
}

/**
 * The drawer's view of every Agent's tool scope.
 *
 * One instance per plugin mount. It holds no registration itself: every deny
 * list is a Cordis effect owned by an Agent's scope, so disposing an Agent
 * removes its own and this module only has to lift them on unload.
 */
export class DrawerScope {
  /**
   * @param {object} options - live bindings.
   * @param {object} options.tools - the `tools` service, for the catalog.
   * @param {(agent?: unknown) => object} options.readConfig - live normalized config.
   * @param {(agent: unknown) => Iterable<string>} [options.activeNames] - names the desk admits (expand mode).
   * @param {(message: string) => void} [options.log] - diagnostic sink.
   */
  constructor(options = {}) {
    this.tools = options.tools
    this.readConfig = options.readConfig ?? (() => undefined)
    this.activeNames = options.activeNames ?? (() => [])
    this.log = options.log ?? (() => {})

    /** Every definition seen so far, hidden ones included: the search index. */
    this.known = new Map()
    /** Installed restrictions, keyed by {@link identityOf}. */
    this.records = new Map()
    /** One Agent per identity, for a catalog-wide refresh. */
    this.agents = new Map()
    /** Nested dispatches currently holding every restriction open. */
    this.depth = 0
    /** Records lifted by the outermost dispatch, reinstalled when it ends. */
    this.lifted = []
    /** How many restrictions the last dispatch lifted, for the bridge's report. */
    this.liftedCount = 0
  }

  /**
   * Every tool the drawer can offer, hidden ones included.
   *
   * The unscoped registry view answers for tools registered after the drawer
   * hid them, so it is re-read on each call; the accumulated map keeps a
   * definition the scope no longer admits describable.
   *
   * @returns {object[]} definitions in discovery order.
   */
  catalog() {
    this.collect(undefined)
    return [...this.known.values()]
  }

  /**
   * Merge one registry view into the known definitions.
   * @param {unknown} agent - the Agent whose view to read, or undefined for the unscoped view.
   */
  collect(agent) {
    if (this.tools === undefined || typeof this.tools.getAll !== 'function') return
    let list
    try {
      list = agent === undefined ? this.tools.getAll() : this.tools.getAll(agent)
    } catch (error) {
      // A scope with several definitions under one name, or no selected root.
      this.log(`getAll failed (${String(error)})`)
      return
    }
    for (const definition of list ?? []) {
      if (definition === null || typeof definition !== 'object') continue
      if (typeof definition.name !== 'string' || definition.name === '') continue
      this.known.set(definition.name, definition)
    }
  }

  /**
   * Recompute one Agent's deny list from the live config and apply it.
   *
   * Called when the Agent is created (so its first step already sees the desk),
   * before each step (so a saved setting lands), and when the registries change.
   * A dispatch in flight defers the change: it reinstalls the lifted lists.
   *
   * An Agent-matching rule may replace the core list or exempt the Agent from
   * the drawer entirely; exemption lifts whatever restriction it had.
   *
   * @param {unknown} agent - the Agent to refresh.
   */
  refresh(agent) {
    if (agent === null || typeof agent !== 'object') return
    const identity = identityOf(agent)
    this.agents.set(identity, agent)
    this.collect(undefined)
    this.collect(agent)
    if (this.depth > 0) return
    let effective
    try {
      effective = this.readConfig(agent)
    } catch (error) {
      this.log(`config read failed (${String(error)})`)
      return
    }
    if (effective?.enabled !== true) {
      this.drop(identity)
      return
    }
    const rule = matchAgentRule(effective.rules, agent)
    if (rule?.exempt === true) {
      this.drop(identity)
      return
    }
    const config = applyAgentRule(effective, rule)
    const keep = keepPredicate(config, this.activeNames(agent))
    this.apply(identity, agent, denyList(this.known.keys(), keep))
  }

  /** Recompute every Agent seen so far, after the registries changed. */
  refreshAll() {
    for (const agent of [...this.agents.values()]) {
      try {
        this.refresh(agent)
      } catch (error) {
        this.log(`refresh failed (${String(error)})`)
      }
    }
  }

  /**
   * Install the deny list, replacing an equivalent one only when it changed.
   * @param {object} identity - {@link identityOf} of the Agent.
   * @param {object} agent - the Agent whose scope carries the restriction.
   * @param {string[]} deny - names to hide.
   */
  apply(identity, agent, deny) {
    const key = deny.join('\n')
    const record = this.records.get(identity)
    if (record !== undefined) {
      if (record.key === key) return
      this.drop(identity)
    }
    if (deny.length === 0) return
    const dispose = install(agent, deny, this)
    if (dispose === undefined) return
    this.records.set(identity, { agent, key, deny, dispose })
  }

  /**
   * Remove one scope's restriction, if any.
   * @param {object} identity - {@link identityOf} of the Agent.
   */
  drop(identity) {
    const record = this.records.get(identity)
    if (record === undefined) return
    this.records.delete(identity)
    let pending
    try {
      pending = record.dispose()
    } catch (error) {
      this.log(`restriction dispose failed (${String(error)})`)
      return
    }
    this.quiet(pending)
  }

  /**
   * Attach a rejection handler to a teardown that nobody awaits.
   * @param {unknown} pending - value returned by a disposer.
   */
  quiet(pending) {
    if (pending !== null && typeof pending === 'object' && typeof pending.then === 'function') {
      pending.catch((error) => this.log(`restriction dispose failed (${String(error)})`))
    }
  }

  /**
   * Forget an Agent that is going away.
   * @param {object} agent - the disposed Agent.
   */
  release(agent) {
    const identity = identityOf(agent)
    this.agents.delete(identity)
    this.drop(identity)
  }

  /**
   * Lift every restriction for a nested dispatch.
   *
   * The teardowns are awaited: a dispatch started right after the call must not
   * resolve against a deny list that is still being removed. Nested dispatches
   * share one lift, and the outermost restore reinstalls each Agent's current
   * deny list.
   *
   * @returns {Promise<() => Promise<void>>} restore callback.
   */
  async suspend() {
    this.depth += 1
    if (this.depth > 1) {
      return async () => {
        this.depth -= 1
      }
    }
    const lifted = [...this.records.values()]
    this.records.clear()
    this.lifted = lifted
    this.liftedCount = lifted.length
    for (const record of lifted) {
      try {
        const pending = record.dispose()
        if (pending !== null && typeof pending === 'object' && typeof pending.then === 'function') await pending
      } catch (error) {
        this.log(`restriction lift failed (${String(error)})`)
      }
    }
    return async () => {
      this.depth -= 1
      if (this.depth > 0) return
      const pending = this.lifted
      this.lifted = []
      for (const record of pending) {
        const dispose = install(record.agent, record.deny, this)
        if (dispose !== undefined) this.records.set(identityOf(record.agent), { ...record, dispose })
      }
    }
  }

  /**
   * Wait until one Agent's scope resolves a tool again.
   *
   * Cordis may report a teardown as settled before the layer mutation it owns
   * has run, so the lift is confirmed against the scope rather than assumed. The
   * wait is bounded, and the caller reports the outcome instead of hanging.
   *
   * @param {object} agent - the Agent running the bridge tool.
   * @param {string} name - the tool the dispatch is about to call.
   * @param {number} [budgetMs] - how long to wait.
   * @returns {Promise<boolean>} whether the scope resolves the tool.
   */
  async resolves(agent, name, budgetMs = 500) {
    if (this.tools === undefined) return true
    const hasGet = typeof this.tools.get === 'function'
    const hasRegistration = typeof this.tools.getRegistration === 'function'
    if (!hasGet && !hasRegistration) return true
    const deadline = Date.now() + budgetMs
    for (;;) {
      try {
        if (hasGet && this.tools.get(name, agent) !== undefined) return true
        // A PTC root answers `get()` only for its program entry (`run_code`).
        // Its other tools are program bindings: visible registrations that are
        // not root entries, so the scope view must be checked as well.
        if (hasRegistration && this.tools.getRegistration(name, agent) !== undefined) return true
      } catch (error) {
        this.log(`tool lookup failed (${String(error)})`)
      }
      if (Date.now() >= deadline) return false
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }

  /** Lift every restriction this instance installed, for plugin unload. */
  releaseAll() {
    for (const record of [...this.records.values()]) {
      this.drop(identityOf(record.agent))
    }
    this.records.clear()
    this.agents.clear()
    this.lifted = []
  }
}
