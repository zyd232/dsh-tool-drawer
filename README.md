# dsh-tool-drawer

English | [中文](README-zh.md)

**Put every tool in a drawer, and bring one to the desk only when it is needed.**

DSH sends the full description of every tool on every single step. With a few plugins and MCP servers, merely listing them eats a large slice of the context window. This plugin keeps only the everyday tools on the desk; everything else stays in a drawer and is taken out when the model asks for it.

## The desk and the drawer

- **Desk** — the everyday tools within reach; their descriptions are always in the prompt.
- **Drawer** — everything else. It costs nothing until it is needed.

## Two modes

| | Drawer (default) | Desk |
|---|---|---|
| Tools in the prompt | The desk only; the list never changes | Desk plus everything touched this session |
| Context | Smallest, and stable | Grows with use |
| Using a drawer tool | Look up → run (one extra hop) | Same, and it moves onto the desk afterwards |
| Prefix cache | Never invalidated | Invalidated whenever the list changes |
| Best for | Local models, long sessions, many tools | Few tools, complex arguments |

Both modes keep the desk fixed, so the model never has to hunt for the basics.

## How it works

Each step DSH resolves the model-visible tools from the registry as the agent sees it: the prompt renders those declarations, and a call the step did not declare fails as `UNKNOWN_TOOL`. So the plugin shrinks the table where the agent's own view is defined — it restricts the agent's scope with `ctx.tools.restrict()`:

- **Drawer mode** admits only the desk set plus four bridge tools — `find_tool`, `describe_tool`, `use_tool`, `mcp_instructions`;
- **Desk mode** also admits whatever this agent already looked up or called (the oldest goes back into the drawer past the desk size);
- the hidden names are listed in a compact **tool drawer** note in the system prompt, with the cheapest way to fetch one: a known name and arguments go straight to `use_tool`, a known name on its own comes back with that tool's parameter schema, and only an unknown name needs `find_tool`;
- `use_tool` lifts the restriction for its own dispatch and puts it back afterwards, so it still runs through the normal tool pipeline: approvals, timeouts and result rendering — images included — behave exactly like a direct call.

Nothing is persisted, no tool registration is changed, and no preset is touched. Unload the plugin and DSH is back to its stock tool list.

## Install

```powershell
dsh plugin --profile <profile> add dsh-tool-drawer
```

Or link a local checkout:

```powershell
dsh plugin --profile <profile> add link:/path/to/dsh-tool-drawer
```

Then add `dsh-tool-drawer` to `dsh.profile.bundles` in the profile's `package.json` and restart DSH.

## Settings

**Settings → Tool drawer**: enable switch, mode, desk tools, desk size, search results, agent rules, MCP instruction offloading. The same panel also renders on the Plugins page: open the **dsh-tool-drawer** bundle and its **Settings** tab.

Desk tools accept **prefix wildcards**: an entry ending in `*` matches every tool whose name starts with that prefix. `mcp__comfy-mcp__*` keeps a whole MCP server's tools on the desk in one line, while an exact name like `read` still matches only itself — the two can be mixed freely in one list. Each agent rule carries its own desk-tool list with the same syntax.

**Agent rules** give individual agents their own desk: a rule matches by **agent preset name** (exact) or **workspace directory** (prefix), and the first matching rule wins. Each rule can:

- replace the global desk-tool list for that agent (wildcards included);
- or skip the drawer entirely, leaving the agent with the stock tool list — handy for bridge or automation agents whose prompts hard-code their `mcp__…` tool names.

"MCP instructions in the drawer" moves every MCP server's instruction text out of the always-on system prompt, leaving a one-line summary; the model reads the full text with `mcp_instructions("<server>")` before first using that server's tools. The model may still use a server once before reading its rules.

The panel follows DSH's language: English by default; DSH's Chinese locale (including browser tags such as `zh-TW`) shows Simplified Chinese.

## Compatibility

Each row pairs a DSH version range — the arms `@deepseek-ai/dsh-*` peers and `engines.dsh` carry — with the plugin releases verified inside it. Older lines are capped at the next line's start (`<x.y.z-0`), so versions outside the verified lines are visibly excluded — npm/pnpm warns at install and DSH reports `incompatible-version` at startup. The newest line stays open, so a future DSH release that doesn't touch the seams still loads; a changed seam makes the plugin step aside instead of breaking your session. `dsh.verifiedWith` records the newest verified build.

| DSH version range | Plugin version | Notes |
|---|---|---|
| `>=0.4.1-alpha.1` | 0.4.4+ | ✅ Verified |
| `>=0.4.0-rc.1 <0.4.1-0` | 0.4.2 – 0.4.3 | ✅ Verified |
| `>=0.3.0-rc.1 <0.4.0-0` | 0.2.0 – 0.4.1 | ✅ Verified |
| `<0.3.0-rc.1` | 0.1.0 – 0.1.2 | ✅ Verified |

_Last verified: DSH `0.4.1-alpha.1`._

## Notes

- A direct call to a drawer tool by its real name still fails with `UNKNOWN_TOOL`, but the error now carries the retrieval route: it tells the model the tool sits in the drawer and to go through `use_tool` (with `describe_tool` first if the arguments are unsure), so an agent that never read the manifest can still recover.
- Drawer mode trades one extra round trip per hidden-tool call for a much smaller prompt.
- Desk mode changes the tool list, which invalidates llama.cpp's prompt prefix cache — expect one slower step per change.
- **PTC roots** (`tool-registry-ptc`, the default agent preset since the 0.4.1 generation): hidden tools are program bindings, not root entries. `use_tool` lifts the deny and dispatches the binding through the root's staged pipeline, so the same pre/post-execute, approval, and result-finalization hooks apply; concurrent calls queue behind each other because the persistent PTC runtime accepts one run per state owner at a time.

## License

MIT
