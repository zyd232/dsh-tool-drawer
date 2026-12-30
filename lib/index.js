/**
 * dsh-tool-drawer — host half.
 *
 * DSH 0.3 resolves each step's model-facing tool table from the root registry as
 * the Agent sees it (`ToolStep.capture(ctx.tools, agent)`): the `system-prompt`
 * tool provider renders those declarations, the session log records them, and a
 * call the step did not declare fails as `UNKNOWN_TOOL`. So the table can only be
 * shrunk where the Agent's own view is defined — `ctx.tools.restrict()` in the
 * Agent's scope — and the drawer lifts that restriction around its own nested
 * dispatch, which keeps a hidden tool callable through `use_tool`.
 *
 * Two modes:
 *  - `proxy` (default): the table holds the desk set plus three bridge tools.
 *    Everything else is reachable through `find_tool` → `describe_tool` →
 *    `use_tool`, which executes through the normal tool pipeline.
 *  - `expand`: the same bridge, but searched or called tools join the Agent's
 *    desk so the next step can call them directly.
 *
 * Nothing is persisted and no registration is mutated: unloading the plugin
 * disposes the restrictions with it and DSH is back to its stock table.
 *
 * @module dsh-tool-drawer
 */
import Schema from '@deepseek-ai/schemastery'
import {
  ALWAYS_KEEP,
  BRIDGE_NAMES,
  DEFAULT_CORE,
  MANIFEST_CONTEXT,
  applyAgentRule,
  buildManifest,
  keepPredicate,
  keywordSearch,
  matchAgentRule,
  offloadMcpSections,
  oneLine,
  resolveConfig,
  takesNoArguments,
  unknownToolHint,
} from './drawer.js'
import { DrawerScope } from './restrict.js'

/** Settings namespace == bundle row id. */
export const name = 'tool-drawer'

/** Services resolved before `apply` runs. */
export const inject = ['tools', 'systemPrompt']

export const Config = Schema.object({
  enabled: Schema.boolean()
    .default(true)
    .description('总开关。关掉后 DSH 恢复原样，所有工具直接可用。')
    .volatile(),
  mode: Schema.string()
    .default('proxy')
    .description('proxy = 代理模式（推荐，最省上下文）；expand = 膨胀模式（用过的工具留在工具表里，调用更准但更占地方）')
    .volatile(),
  coreTools: Schema.string()
    .default(DEFAULT_CORE.join(', '))
    .description('常驻工具：始终直接可用，不需要搜索。逗号分隔；支持 mcp__服务器__* 前缀通配。')
    .volatile(),
  agentRules: Schema.string()
    .default('')
    .description('按 agent 的规则（JSON 数组）：preset/cwd 匹配会话，core 覆盖常驻工具，exempt 让该 agent 完全跳过抽屉。在设置界面编辑。')
    .volatile(),
  maxActive: Schema.number()
    .step(1)
    .min(1)
    .max(128)
    .default(20)
    .description('膨胀模式下最多同时展开几个工具，超出的先收起来。')
    .volatile(),
  searchLimit: Schema.number()
    .step(1)
    .min(1)
    .max(20)
    .default(6)
    .description('每次搜索最多返回几个工具。')
    .volatile(),
  mcpInstructions: Schema.boolean()
    .default(true)
    .description('把每台 MCP 服务器的操作规程（instructions）移出常驻系统提示词，只留一行摘要，模型用 mcp_instructions 按需读全文。代价是模型可能先斩后奏用一次某台服务器。')
    .volatile(),
})

/** Canonical output schema: a plain JSON object, rendered by each tool. */
const OBJECT_OUTPUT = { type: 'object', additionalProperties: true, properties: {} }

/**
 * Placement of the drawer note among the runtime contexts.
 *
 * The shipped contexts sit in 100–220 (`working-directory` … `plugin CLIs`), so
 * the note lands after them and before anything a profile appends.
 */
const MANIFEST_ORDER = 300

/** Execution call ids are strings; anything opaque works at runtime. */
let callSequence = 0

/**
 * Serializes staged pipeline dispatches through one slot. The persistent PTC
 * runtime rejects concurrent runs for one state owner, so two overlapping
 * `use_tool` calls must not dispatch at the same time; chaining every
 * pipeline section through this queue keeps exactly one dispatch in flight
 * per module (shared across mounts, like `callSequence`).
 * A rejected run settles the chain (the noop handlers below), so one bad
 * call never jams the rest. A dispatch that itself called `use_tool` would
 * queue behind its own run — no shipped tool does that today.
 */
let programQueue = Promise.resolve()

/**
 * Whether a tool is exposed as a PTC program binding instead of a root entry.
 * A PTC root's `get()` only answers its program entry (`run_code`); its other
 * tools resolve through `getRegistration()` once the drawer's deny is lifted.
 * @param {object} tools - the tools service.
 * @param {unknown} agent - the Agent's scope.
 * @param {string} name - tool name.
 * @returns {boolean} true when the tool is a program binding, not a root entry.
 */
function isProgramBinding(tools, agent, name) {
  if (tools === undefined || typeof tools.get !== 'function' || typeof tools.getRegistration !== 'function') return false
  try {
    return tools.get(name, agent) === undefined && tools.getRegistration(name, agent) !== undefined
  } catch {
    return false
  }
}

/**
 * Resolve the PTC root's staged execution pipeline for a single call.
 * `ctx.tools.execute()` only dispatches root entries, and a PTC root's only
 * entry is `run_code`; a nested run_code is rejected by the persistent runtime.
 * Its pipeline can prepare/dispatch/complete one binding instead, keeping the
 * normal policy, approval, wrapper, and result-finalization hooks.
 *
 * INTERNAL SEAM: `ToolsService`'s documented surface has no pipeline member —
 * the registries returned by `selectRoot()` carry one, observed on DSH
 * 0.4.0-rc.1 … 0.4.1-alpha.x. The shape check below is the guard: if a future
 * DSH moves or renames it, this returns undefined and `use_tool` falls back
 * to `ctx.tools.execute()`, degrading to the pre-PTC behavior instead of
 * breaking. Revisit when the host exposes a formal single-binding dispatch.
 * @param {object} tools - the tools service.
 * @param {unknown} agent - the Agent's scope.
 * @returns {object|undefined} the pipeline, when this is a PTC root.
 */
function programPipeline(tools, agent) {
  if (tools === undefined || typeof tools.selectRoot !== 'function') return undefined
  try {
    const root = tools.selectRoot(agent)
    const pipeline = root?.pipeline
    if (pipeline !== null && typeof pipeline === 'object'
      && typeof pipeline.prepare === 'function'
      && typeof pipeline.dispatch === 'function'
      && typeof pipeline.complete === 'function') return pipeline
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Install the drawer.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Record<string, unknown>} config - mounted config.
 */
export function apply(ctx, config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const readConfig = () => resolveConfig(raw)
  const log = (message) => ctx.logger?.debug?.(`tool-drawer: ${message}`)

  /** Per-agent desk state (`expand` mode only). */
  const states = new WeakMap()
  /** Inner tool content held between `execute` and `finalizeContent`. */
  const held = new Map()

  function stateOf(agent) {
    let state = states.get(agent)
    if (state === undefined) {
      state = { active: new Map() }
      states.set(agent, state)
    }
    return state
  }

  /** Names the desk admits beyond the configured core set. */
  function activeNames(agent) {
    const state = states.get(agent)
    return state === undefined ? [] : state.active.keys()
  }

  const scope = new DrawerScope({
    tools: ctx.tools,
    readConfig,
    activeNames,
    log,
  })

  /** The config one Agent operates under: a matching rule may replace the core list or exempt it. */
  function configFor(agent) {
    const config = readConfig()
    const rule = matchAgentRule(config.rules, agent)
    if (rule?.exempt === true) return { ...config, enabled: false }
    return applyAgentRule(config, rule)
  }

  // A restriction lives in the Agent's scope, not in this plugin's, so nothing
  // disposes it when the plugin goes away. Lift them explicitly: otherwise
  // disabling or replacing the plugin would leave the drawer shut with no way
  // to open it again.
  ctx.effect(() => () => scope.releaseAll(), 'tool-drawer: scope restrictions')

  /** Full MCP instruction texts held while their sections show only a summary. */
  const mcpInstructionCache = new Map()

  // The `mcp:<server>` sections dsh-mcp-client contributes carry the servers'
  // full instructions. With the setting on, swap each for a one-line summary in
  // the assembly waterfall and keep the full text for mcp_instructions. The
  // waterfall text is authoritative, so this needs no cooperation from the MCP
  // side; an assembly failure here must never take the prompt down with it.
  ctx.on('system-prompt/assemble', async (assembly, _context, next) => {
    const result = await next()
    try {
      if (readConfig().mcpInstructions) offloadMcpSections(result?.sections, mcpInstructionCache)
    } catch (error) {
      log(`mcp instruction offload skipped (${String(error)})`)
    }
    return result
  })

  // A direct call to a drawer-hidden tool fails as UNKNOWN_TOOL; that failure
  // still runs the post-execute waterfall, so append the retrieval route to
  // the error text the model sees.
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    try {
      if (decision === undefined || decision.kind !== 'accept') return decision
      if (result === null || typeof result !== 'object' || result.isError !== true) return decision
      const message = typeof result.error?.message === 'string' ? result.error.message : ''
      const blocks = Array.isArray(result.content) ? result.content : []
      const text = blocks
        .filter((block) => block !== null && typeof block === 'object' && block.type === 'text')
        .map((block) => String(block.text ?? ''))
        .join('\n')
      const match = /unknown tool "([^"]+)"/u.exec(message) ?? /unknown tool "([^"]+)"/u.exec(text)
      if (match === null) return decision
      const name = match[1]
      if (!catalog().some((definition) => definition.name === name)) return decision
      return { kind: 'accept', content: [...blocks, { type: 'text', text: unknownToolHint(name) }] }
    } catch (error) {
      log(`unknown-tool hint skipped (${String(error)})`)
      return decision
    }
  })

  /** Every tool the drawer can offer, hidden ones included. */
  function catalog() {
    return scope.catalog()
  }

  function activate(agent, names, maxActive) {
    if (agent === undefined || agent === null) return
    const state = stateOf(agent)
    for (const toolName of names) {
      state.active.delete(toolName)
      state.active.set(toolName, true)
    }
    while (state.active.size > maxActive) {
      const oldest = state.active.keys().next().value
      if (oldest === undefined) break
      state.active.delete(oldest)
    }
    // Land the new desk before the next step captures its tool table.
    scope.refresh(agent)
  }

  // ---- the restrictions: one deny list per Agent -------------------------
  ctx.on('agent/created', ({ agent }) => {
    try {
      scope.refresh(agent)
    } catch (error) {
      log(`initial refresh failed (${String(error)})`)
    }
  })
  // The step's table was captured before this listener runs, so a config change
  // lands one step later; the initial restriction and every desk change are
  // applied outside the step boundary and need no delay.
  ctx.on(
    'agent/pre-step',
    (payload, next) => {
      try {
        scope.refresh(payload?.agent)
      } catch (error) {
        log(`refresh failed (${String(error)})`)
      }
      return next?.()
    },
  )
  ctx.on('agent/disposed', ({ agent }) => {
    scope.release(agent)
  })
  // A registry change (MCP server, another plugin) adds names the current deny
  // list does not cover; refresh after the emit so the new names are hidden
  // before the next step captures its table.
  ctx.on('tools/change', () => {
    queueMicrotask(() => {
      try {
        scope.refreshAll()
      } catch (error) {
        log(`registry refresh failed (${String(error)})`)
      }
    })
  })

  // ---- bridge tools -------------------------------------------------------
  const searchTool = {
    name: 'find_tool',
    description:
      '在"工具抽屉"里按关键词查找工具。这个插件把不常用的工具收起来了：先搜索拿到名字，需要参数就调 describe_tool，最后用 use_tool 执行。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词，中英文都行，例如「图片」「workflow」「web」「mcp」' },
        limit: { type: 'integer', description: '最多返回几个，默认取插件设置' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: OBJECT_OUTPUT,
      render(_args, value) {
        const matches = Array.isArray(value?.matches) ? value.matches : []
        if (matches.length === 0) {
          return [{ type: 'text', text: `没有找到匹配的工具。${value?.hint ?? '换个关键词试试，或者用 describe_tool 直接查名字。'}` }]
        }
        const lines = matches.map((match) => `· ${match.name} — ${match.description ?? ''}`)
        const tail =
          value?.mode === 'expand'
            ? '这些工具已放进工具表，下一步可以直接调用。'
            : '知道参数就直接 use_tool({ name, arguments })；不确定参数就先 describe_tool(name)。'
        return [{ type: 'text', text: `${lines.join('\n')}\n\n${tail}` }]
      },
    },
    async execute(args, exec) {
      const effective = configFor(exec.agent)
      const query = String(args?.query ?? '')
      const limit = Number.isFinite(Number(args?.limit)) ? Number(args.limit) : effective.searchLimit
      const keep = keepPredicate(effective, activeNames(exec.agent))
      const searchable = catalog().filter((definition) => !keep(definition.name) && !BRIDGE_NAMES.includes(definition.name))
      const matches = keywordSearch(searchable, query, limit)
      if (effective.mode === 'expand' && matches.length > 0) {
        activate(exec.agent, matches.map((match) => match.name), effective.maxActive)
      }
      const result = {
        mode: effective.mode,
        matches: matches.map((match) => ({ name: match.name, description: match.description })),
      }
      if (matches.length === 0) {
        result.hint = `没有找到与「${query}」相关的工具；可以换关键词，或调 describe_tool 直接查已知名字。`
      }
      return result
    },
  }

  const describeTool = {
    name: 'describe_tool',
    description: '查看"工具抽屉"里某个工具的完整说明和参数格式。执行前用它确认参数怎么填。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '工具名，例如 mcp__comfy-mcp__generate_image' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    output: {
      schema: OBJECT_OUTPUT,
      render(_args, value) {
        if (value?.isError === true) return [{ type: 'text', text: String(value?.text ?? '工具不存在') }]
        return [
          {
            type: 'text',
            text: `工具：${value.name}\n说明：${value.description ?? '（无）'}\n参数：${value.parameters ?? '{}'}\n\n调用：use_tool({ name: "${value.name}", arguments: { ... } })`,
          },
        ]
      },
    },
    execute(args) {
      const toolName = String(args?.name ?? '').trim()
      const definition = catalog().find((entry) => entry.name === toolName)
      if (definition === undefined) {
        return { isError: true, text: `没有这个工具：${toolName || '(空)'}。先用 find_tool 查一下。` }
      }
      return {
        name: definition.name,
        description: oneLine(definition.description, 400),
        parameters: JSON.stringify(definition.parameters ?? {}, null, 2),
      }
    },
  }

  const callTool = {
    name: 'use_tool',
    description:
      '执行"工具抽屉"里的工具。知道参数就直接填 arguments 执行；只给 name 不给 arguments 时返回该工具的参数表，不执行。返回内容就是那个工具的真实结果。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '工具名' },
        arguments: {
          type: 'object',
          additionalProperties: true,
          description: '该工具的参数对象；省略时返回该工具的参数表，不执行',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
    output: {
      schema: OBJECT_OUTPUT,
      render(_args, value) {
        if (value?.preview === true) {
          return [
            {
              type: 'text',
              text: `工具：${value.tool}\n说明：${value.description ?? '（无）'}\n参数：${value.parameters ?? '{}'}\n\n按上面的格式填好 arguments，再调 use_tool({ name: "${value.tool}", arguments: { ... } }) 执行。`,
            },
          ]
        }
        const text = String(value?.text ?? '')
        const prefix = value?.isError === true ? `工具 ${value?.tool ?? ''} 报错：\n` : ''
        return [{ type: 'text', text: `${prefix}${text === '' ? '(无输出)' : text}` }]
      },
    },
    finalizeContent(exec) {
      // Executor-owned last mile: must not throw, and undefined keeps the render.
      try {
        const content = held.get(exec.callId)
        if (content === undefined) return undefined
        held.delete(exec.callId)
        return content.length > 0 ? content : undefined
      } catch {
        return undefined
      }
    },
    async execute(args, exec) {
      const toolName = String(args?.name ?? '').trim()
      if (toolName === '') throw new Error('use_tool 需要 name 参数：要调用哪个工具')
      if (BRIDGE_NAMES.includes(toolName)) throw new Error(`桥接工具不能通过 use_tool 调用自己：${toolName}`)
      const definition = catalog().find((entry) => entry.name === toolName)
      if (definition === undefined) {
        throw new Error(`没有这个工具：${toolName}。先 find_tool 查找，或用 describe_tool 确认名字。`)
      }
      const effective = readConfig()
      const raw = args?.arguments
      const supplied = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      // No arguments given: a tool that needs some answers with its schema instead
      // of a guaranteed validation error, so one call replaces describe → call.
      if (!supplied && !takesNoArguments(definition)) {
        return {
          tool: toolName,
          preview: true,
          description: oneLine(definition.description, 400),
          parameters: JSON.stringify(definition.parameters ?? {}, null, 2),
        }
      }
      callSequence += 1
      const callId = `tw-${Date.now().toString(36)}-${callSequence}`
      const payload = supplied ? raw : {}
      // The Agent's scope denies this tool while it sits in the drawer; lift the
      // restriction so the pipeline resolves the entry, then restore it.
      const restore = await scope.suspend()
      let batch
      try {
        if (!(await scope.resolves(exec.agent, toolName))) {
          return {
            tool: toolName,
            isError: true,
            text: `工具 ${toolName} 仍被作用域收窄挡住（已撤销 ${scope.liftedCount} 层）。这是插件缺陷，请把这条消息反馈给作者。`,
          }
        }
        const pipeline = isProgramBinding(ctx.tools, exec.agent, toolName)
          ? programPipeline(ctx.tools, exec.agent)
          : undefined
        if (pipeline !== undefined) {
          // Queue behind any in-flight dispatch: the persistent PTC runtime
          // rejects concurrent runs for one state owner. The depth-counted
          // lift above stays open until this call's restore runs, so the
          // queued dispatch still resolves against the lifted scope.
          const queued = programQueue.then(async () => {
            const prepared = await pipeline.prepare({
              callId,
              name: toolName,
              arguments: payload,
              ...(exec.agent === undefined ? {} : { agent: exec.agent }),
              signal: exec.signal,
            })
            let outcome = prepared
            if (prepared.kind === 'dispatch') outcome = await pipeline.dispatch(prepared.exec)
            return pipeline.complete(prepared.exec, outcome)
          })
          programQueue = queued.then(() => undefined, () => undefined)
          const result = await queued
          batch = { results: [{ callId, result }] }
        } else {
          batch = await ctx.tools.execute({
            calls: [{ type: 'tool-call', id: callId, name: toolName, arguments: JSON.stringify(payload) }],
            signal: exec.signal,
            agent: exec.agent,
          })
        }
      } catch (error) {
        return { tool: toolName, isError: true, text: `调用失败：${error instanceof Error ? error.message : String(error)}` }
      } finally {
        await restore()
      }
      const outcome = batch?.results?.[0]?.result
      if (outcome === undefined) throw new Error(`工具 ${toolName} 没有返回结果`)
      const content = Array.isArray(outcome.content) ? outcome.content : []
      held.set(exec.callId, content)
      if (held.size > 64) held.delete(held.keys().next().value)
      if (effective.mode === 'expand') activate(exec.agent, [toolName], effective.maxActive)
      const text = content
        .filter((block) => block !== null && typeof block === 'object' && block.type === 'text')
        .map((block) => String(block.text ?? ''))
        .join('\n')
      return { tool: toolName, isError: outcome.isError === true, text }
    },
  }

  const instructionsTool = {
    name: 'mcp_instructions',
    description:
      '读取某台 MCP 服务器的操作规程全文（开启「MCP 指令抽屉化」后，规程常驻位置只剩一行摘要）。不给 server 时列出当前已缓存的服务器。首次调用某台服务器的 mcp__<服务器>__* 工具前应先读它的规程。',
    parameters: {
      type: 'object',
      properties: {
        server: { type: 'string', description: 'MCP 服务器名，例如 comfy-mcp；省略则列出已缓存的服务器' },
      },
      additionalProperties: false,
    },
    output: {
      schema: OBJECT_OUTPUT,
      render(_args, value) {
        if (value?.isError === true) return [{ type: 'text', text: String(value?.text ?? '没有缓存') }]
        return [{ type: 'text', text: String(value?.text ?? '(无输出)') }]
      },
    },
    execute(args) {
      const effective = readConfig()
      const server = String(args?.server ?? '').trim()
      if (server === '') {
        const servers = [...mcpInstructionCache.keys()].sort()
        if (servers.length === 0) {
          return {
            text: effective.mcpInstructions
              ? '还没有缓存任何 MCP 规程：开关打开后的第一次系统提示词组装会把各台服务器的规程收进缓存，稍后再试，或直接给出服务器名。'
              : '「MCP 指令抽屉化」未开启，各服务器的规程目前完整常驻在系统提示词里，直接阅读即可。',
          }
        }
        return { text: `已缓存的 MCP 服务器：${servers.join('、')}。调用 mcp_instructions(server) 读取某一台的全文。` }
      }
      const full = mcpInstructionCache.get(server)
      if (full === undefined) {
        return { isError: true, text: `没有缓存服务器 ${server} 的规程。不带参数调用 mcp_instructions 查看已缓存的服务器；新连上的服务器要等下一次系统提示词组装才进缓存。` }
      }
      return { text: full }
    },
  }

  for (const definition of [searchTool, describeTool, callTool, instructionsTool]) {
    ctx.effect(() => {
      try {
        const dispose = ctx.tools.register(definition)
        return () => dispose()
      } catch (error) {
        // A name collision (e.g. another tool-search plugin) must not take the
        // whole profile down; the remaining bridge tools still work.
        ctx.logger?.warn?.(`tool-drawer: ${definition.name} 注册失败：${String(error)}`)
        return () => {}
      }
    }, `tool-drawer: ${definition.name}`)
  }

  // ---- the drawer index ---------------------------------------------------
  // A runtime context whose text is resolved per assembly, so each Agent is told
  // exactly what its own drawer holds. Empty text contributes nothing.
  ctx.effect(
    () =>
      ctx.systemPrompt.context({
        name: MANIFEST_CONTEXT,
        order: MANIFEST_ORDER,
        interpolate: false,
        required: true,
        text(context) {
          try {
            const agent = context?.scope
            const effective = configFor(agent)
            if (!effective.enabled) return ''
            const keep = keepPredicate(effective, activeNames(agent))
            const hidden = catalog().filter((entry) => !keep(entry.name) && !ALWAYS_KEEP.includes(entry.name))
            return buildManifest(hidden, effective.mode, effective.mcpInstructions)
          } catch (error) {
            log(`manifest skipped (${String(error)})`)
            return ''
          }
        },
      }),
    'tool-drawer: drawer note',
  )
}
