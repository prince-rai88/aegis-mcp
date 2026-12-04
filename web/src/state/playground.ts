/**
 * App state: the workspace (agents and custom tools), which agent is open,
 * an undo stack, and graph emphasis. Every finding the UI shows is derived
 * from the workspace by the real engine (see useEvaluation), so state never
 * drifts from what the engine says.
 *
 * The workspace is saved to this browser's localStorage only. Nothing is sent
 * anywhere.
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import {
  evaluate,
  makeCatalog,
  planFixes,
  type Capability,
  type Catalog,
  type Evaluation,
  type FixKind,
  type FixOption,
  type Revoked,
  type ToolDef,
} from '@/engine/adapter'
import { fixGerund, ruleTitle } from '@/engine/copy'
import { SCENARIOS } from './scenarios'
import {
  DEFAULT_AGENT_ID,
  cleanName,
  defaultWorkspace,
  exampleAgents,
  newCustomToolId,
  newId,
  sanitizeWorkspace,
  type Agent,
  type Workspace,
} from './workspace'

export type { Agent, Workspace }

export interface LastFix {
  agentId: string
  ruleId: string
  kind: FixKind
  /** The permission taken away. */
  capability: Capability
  /** Tools that lost the permission (revoke) or were disconnected (disconnect). */
  tools: string[]
  scoreBefore: number
  pathsBefore: number
  /** The agent's tools and removed permissions before the fix, for the before/after comparison. */
  before: { tools: string[]; revoked: Revoked }
}

/**
 * What the graph emphasises. `node`: a node and its neighbours. `path`: the
 * tools and capabilities of one finding. `fix`: what one of that finding's
 * fixes removes (the recommended one if `optionId` is omitted).
 */
export type GraphFocus =
  | { kind: 'node'; id: string }
  | { kind: 'path'; ruleId: string }
  | { kind: 'fix'; ruleId: string; optionId?: string }

export type View = 'fleet' | 'agent'

/** One server from an imported MCP config, as the user confirmed it. */
export interface ImportedTool {
  name: string
  /** The built-in tool to use, or null to create a custom tool. */
  builtIn: string | null
  /** Permissions for a custom tool. */
  capabilities: Capability[]
}

/** A change to one agent, in words: "Connected Gmail". */
interface Note {
  agentId: string
  text: string
}

interface Snapshot {
  workspace: Workspace
  lastFix: LastFix | null
  /** The change that was made after this snapshot, so Undo can say what it undid. */
  note?: Note
}

/** One line in an agent's activity timeline. Kept for this session only. */
export interface ActivityEntry {
  id: number
  agentId: string
  text: string
  /** The engine's risk score and attack path count after the change. */
  score: number
  paths: number
  at: number
}

const MAX_ACTIVITY = 200

interface PlaygroundState extends Snapshot {
  activeAgentId: string
  view: View
  past: Snapshot[]
  /** Selection the user made (clicked node, "Highlight path"). */
  pinned: GraphFocus | null
  /** Transient emphasis while hovering or focusing a finding. Wins over `pinned`. */
  preview: GraphFocus | null
  /** After a fix, whether the graph shows the agent as it is now or as it was before the fix. */
  graphShows: 'after' | 'before'
  activity: ActivityEntry[]

  connect: (toolId: string) => void
  disconnect: (toolId: string) => void
  /**
   * Apply one fix for a finding on the open agent: the recommended one, or the
   * option with this ID. Returns the option applied, or null if there is none.
   */
  applyFix: (ruleId: string, optionId?: string) => FixOption | null
  /** Give a connected tool back the permissions removed from it. */
  restorePermissions: (toolId: string) => void
  /** Open an agent from a share link as a new agent. */
  openShared: (tools: string[], revoked: Revoked, ignored: number) => void
  /** A message for the user that is not tied to one panel, such as what happened to a share link. */
  notice: string | null
  dismissNotice: () => void
  /** The guided tour's current step, or null when it is not showing. `auto` is true when it started by itself on a first visit. */
  tour: { step: number; auto: boolean } | null
  startTour: (auto?: boolean) => void
  setTourStep: (step: number) => void
  /** Close the tour and remember not to start it again on its own. */
  endTour: () => void
  /** Replace the open agent's tools with a ready-made scenario. */
  loadScenario: (scenarioId: string) => void
  undo: () => void
  reset: () => void

  openAgent: (agentId: string) => void
  showFleet: () => void
  createAgent: (name: string, tools?: string[]) => string | null
  renameAgent: (agentId: string, name: string) => void
  deleteAgent: (agentId: string) => void
  loadExamples: () => void
  /** Create an agent from imported servers, in one undo step: built-in tools by ID, the rest as new custom tools. */
  importAgent: (name: string, tools: ImportedTool[]) => string | null

  /** Add a custom tool, or update one with the same ID. */
  saveCustomTool: (tool: ToolDef) => void
  /** Remove a custom tool from the catalog and from every agent. */
  deleteCustomTool: (toolId: string) => void
  /** Replace the workspace (undoable). */
  replaceWorkspace: (workspace: Workspace) => void

  setPinned: (focus: GraphFocus | null) => void
  setPreview: (focus: GraphFocus | null) => void
  setGraphShows: (shows: 'after' | 'before') => void
}

type Data = Pick<
  PlaygroundState,
  'workspace' | 'lastFix' | 'activeAgentId' | 'view' | 'past' | 'pinned' | 'preview' | 'graphShows' | 'activity' | 'notice' | 'tour'
>

const initialData = (): Data => ({
  workspace: defaultWorkspace(),
  lastFix: null,
  activeAgentId: DEFAULT_AGENT_ID,
  view: 'agent',
  past: [],
  pinned: null,
  preview: null,
  graphShows: 'after',
  activity: [],
  notice: null,
  tour: null,
})

export const TOUR_DONE_KEY = 'aegis-tour-done'

let activityId = 0

const builtInIds = new Set(Object.keys(makeCatalog().registry))

const catalogCache = new WeakMap<ToolDef[], Catalog>()
function catalogFor(customTools: ToolDef[]): Catalog {
  let catalog = catalogCache.get(customTools)
  if (!catalog) {
    catalog = makeCatalog(customTools)
    catalogCache.set(customTools, catalog)
  }
  return catalog
}

export const selectActiveAgent = (s: Pick<PlaygroundState, 'workspace' | 'activeAgentId'>): Agent | undefined =>
  s.workspace.agents.find((a) => a.id === s.activeAgentId)

export const selectCatalog = (s: Pick<PlaygroundState, 'workspace'>): Catalog => catalogFor(s.workspace.customTools)

/** The engine's evaluation of one agent, with its removed permissions applied. */
export function evaluateAgent(agent: Agent, catalog: Catalog): Evaluation {
  return evaluate(agent.tools, catalog, agent.name, agent.revoked)
}

/** An agent with new tools and removed permissions. Removed permissions of tools no longer connected are dropped. */
function withTools(agent: Agent, tools: string[], revoked: Revoked = agent.revoked ?? {}): Agent {
  const kept = Object.fromEntries(Object.entries(revoked).filter(([toolId, caps]) => tools.includes(toolId) && caps.length > 0))
  const { revoked: _old, ...rest } = agent
  return Object.keys(kept).length > 0 ? { ...rest, tools, revoked: kept } : { ...rest, tools }
}

export const usePlayground = create<PlaygroundState>()(
  persist(
    (set, get) => {
      /** Record an undo step and apply a new workspace. Graph emphasis is cleared: it may point at things that are gone. */
      /** Add a timeline line for an agent, with the engine's verdict after the change. */
      const log = (note: Note | undefined) => {
        if (!note) return
        const { workspace, activity } = get()
        const agent = workspace.agents.find((a) => a.id === note.agentId)
        if (!agent) return
        const evaluation = evaluateAgent(agent, catalogFor(workspace.customTools))
        const entry: ActivityEntry = {
          id: ++activityId,
          agentId: agent.id,
          text: note.text,
          score: evaluation.score,
          paths: evaluation.paths.length,
          at: Date.now(),
        }
        set({ activity: [...activity, entry].slice(-MAX_ACTIVITY) })
      }

      /** Record an undo step and apply a new workspace. Graph emphasis is cleared: it may point at things that are gone. */
      const commit = (workspace: Workspace, lastFix: LastFix | null = null, extra: Partial<Data> = {}, note?: Note) => {
        const { workspace: before, lastFix: lastBefore, past } = get()
        set({
          workspace,
          lastFix,
          past: [...past, { workspace: before, lastFix: lastBefore, note }],
          pinned: null,
          preview: null,
          graphShows: 'after',
          ...extra,
        })
        log(note)
      }

      const updateActiveTools = (update: (tools: string[], catalog: Catalog) => string[] | null, text: string) => {
        const state = get()
        const agent = selectActiveAgent(state)
        if (!agent) return
        const catalog = selectCatalog(state)
        const tools = update(agent.tools, catalog)
        if (!tools) return
        const ordered = catalog.tools.map((t) => t.id).filter((id) => tools.includes(id))
        commit(
          { ...state.workspace, agents: state.workspace.agents.map((a) => (a.id === agent.id ? withTools(a, ordered) : a)) },
          null,
          {},
          { agentId: agent.id, text },
        )
      }

      const toolName = (toolId: string) => selectCatalog(get()).names[toolId] ?? toolId

      return {
        ...initialData(),

        connect: (toolId) =>
          updateActiveTools(
            (tools, catalog) =>
              !Object.hasOwn(catalog.registry, toolId) || tools.includes(toolId) ? null : [...tools, toolId],
            `Connected ${toolName(toolId)}`,
          ),

        disconnect: (toolId) =>
          updateActiveTools(
            (tools) => (tools.includes(toolId) ? tools.filter((t) => t !== toolId) : null),
            `Disconnected ${toolName(toolId)}`,
          ),

        openShared: (tools, revoked, ignored) => {
          const state = get()
          const id = newId('agent')
          const known = selectCatalog(state).tools.map((t) => t.id).filter((t) => tools.includes(t))
          commit(
            { ...state.workspace, agents: [...state.workspace.agents, withTools({ id, name: 'Shared agent', tools: [] }, known, revoked)] },
            null,
            {
              activeAgentId: id,
              view: 'agent',
              notice:
                'Opened a shared agent from a link.' +
                (ignored > 0 ? ` Ignored ${ignored} unknown ${ignored === 1 ? 'entry' : 'entries'} in the link.` : ''),
            },
            { agentId: id, text: 'Opened from a share link' },
          )
        },

        dismissNotice: () => set({ notice: null }),

        startTour: (auto = false) => {
          const state = get()
          // The tour walks through the agent view, so it needs an agent to show.
          const agent = selectActiveAgent(state) ?? state.workspace.agents[0]
          if (!agent) return
          set({ tour: { step: 0, auto }, view: 'agent', activeAgentId: agent.id, pinned: null, preview: null })
        },

        setTourStep: (step) => {
          const tour = get().tour
          if (tour) set({ tour: { step, auto: false } })
        },

        endTour: () => {
          try {
            localStorage.setItem(TOUR_DONE_KEY, '1')
          } catch {
            // Without storage the tour may show again next visit; nothing else breaks.
          }
          set({ tour: null })
        },

        loadScenario: (scenarioId) => {
          const scenario = SCENARIOS.find((s) => s.id === scenarioId)
          const state = get()
          const agent = selectActiveAgent(state)
          if (!scenario || !agent) return
          const catalog = selectCatalog(state)
          const tools = catalog.tools.map((t) => t.id).filter((id) => scenario.tools.includes(id))
          commit(
            { ...state.workspace, agents: state.workspace.agents.map((a) => (a.id === agent.id ? withTools(a, tools, {}) : a)) },
            null,
            {},
            { agentId: agent.id, text: `Loaded the ${scenario.name} scenario` },
          )
        },

        applyFix: (ruleId, optionId) => {
          const state = get()
          const agent = selectActiveAgent(state)
          if (!agent) return null
          const before = evaluateAgent(agent, selectCatalog(state))
          const options = planFixes(before, ruleId)
          const option = optionId ? options.find((o) => o.id === optionId) : options[0]
          if (!option) return null
          commit(
            {
              ...state.workspace,
              agents: state.workspace.agents.map((a) =>
                a.id === agent.id ? withTools(a, option.after.tools, option.after.revoked) : a,
              ),
            },
            {
              agentId: agent.id,
              ruleId,
              kind: option.kind,
              capability: option.capability,
              tools: option.tools,
              scoreBefore: before.score,
              pathsBefore: before.paths.length,
              before: { tools: before.tools, revoked: before.revoked },
            },
            {},
            { agentId: agent.id, text: `Fixed ${ruleTitle(ruleId)} by ${fixGerund(option, before.names)}` },
          )
          return option
        },

        restorePermissions: (toolId) => {
          const state = get()
          const agent = selectActiveAgent(state)
          if (!agent?.revoked?.[toolId]) return
          const { [toolId]: _restored, ...revoked } = agent.revoked
          commit(
            {
              ...state.workspace,
              agents: state.workspace.agents.map((a) => (a.id === agent.id ? withTools(a, a.tools, revoked) : a)),
            },
            null,
            {},
            { agentId: agent.id, text: `Restored the permissions removed from ${toolName(toolId)}` },
          )
        },

        undo: () => {
          const { past, activeAgentId } = get()
          const previous = past[past.length - 1]
          if (!previous) return
          const agentStillThere = previous.workspace.agents.some((a) => a.id === activeAgentId)
          const { note, ...snapshot } = previous
          set({
            ...snapshot,
            past: past.slice(0, -1),
            pinned: null,
            preview: null,
            graphShows: 'after',
            ...(agentStillThere ? {} : { view: 'fleet' as const }),
          })
          if (note) log({ agentId: note.agentId, text: `Undid: ${note.text}` })
        },

        reset: () => set(initialData()),

        openAgent: (agentId) => {
          if (!get().workspace.agents.some((a) => a.id === agentId)) return
          set({ activeAgentId: agentId, view: 'agent', pinned: null, preview: null, graphShows: 'after' })
        },

        showFleet: () => set({ view: 'fleet', pinned: null, preview: null }),

        createAgent: (name, tools = []) => {
          const clean = cleanName(name)
          if (!clean) return null
          const state = get()
          const catalog = selectCatalog(state)
          const id = newId('agent')
          const known = catalog.tools.map((t) => t.id).filter((t) => tools.includes(t))
          commit(
            { ...state.workspace, agents: [...state.workspace.agents, { id, name: clean, tools: known }] },
            null,
            {},
            { agentId: id, text: `Created ${clean}` },
          )
          return id
        },

        renameAgent: (agentId, name) => {
          const clean = cleanName(name)
          const state = get()
          if (!clean || !state.workspace.agents.some((a) => a.id === agentId)) return
          commit(
            { ...state.workspace, agents: state.workspace.agents.map((a) => (a.id === agentId ? { ...a, name: clean } : a)) },
            null,
            {},
            { agentId, text: `Renamed to ${clean}` },
          )
        },

        deleteAgent: (agentId) => {
          const state = get()
          if (!state.workspace.agents.some((a) => a.id === agentId)) return
          const agents = state.workspace.agents.filter((a) => a.id !== agentId)
          commit({ ...state.workspace, agents }, null, state.activeAgentId === agentId ? { view: 'fleet' } : {})
        },

        loadExamples: () => {
          const state = get()
          commit({ ...state.workspace, agents: [...state.workspace.agents, ...exampleAgents()] }, null, { view: 'fleet' })
        },

        importAgent: (name, imported) => {
          const clean = cleanName(name)
          if (!clean) return null
          const state = get()
          const catalog = selectCatalog(state)
          const taken = new Set(catalog.tools.map((t) => t.name.toLowerCase()))
          const uniqueName = (base: string) => {
            let candidate = base
            for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base} (${n})`
            taken.add(candidate.toLowerCase())
            return candidate
          }
          const customTools: ToolDef[] = []
          const toolIds: string[] = []
          for (const tool of imported) {
            if (tool.builtIn && builtInIds.has(tool.builtIn)) {
              toolIds.push(tool.builtIn)
              continue
            }
            const toolName = cleanName(tool.name)
            if (!toolName) continue
            const id = newCustomToolId(toolName)
            customTools.push({ id, name: uniqueName(toolName), capabilities: [...new Set(tool.capabilities)], builtIn: false })
            toolIds.push(id)
          }
          const agentId = newId('agent')
          const all = [...state.workspace.customTools, ...customTools]
          const ordered = makeCatalog(all).tools.map((t) => t.id).filter((id) => toolIds.includes(id))
          commit(
            { customTools: all, agents: [...state.workspace.agents, { id: agentId, name: clean, tools: ordered }] },
            null,
            { activeAgentId: agentId, view: 'agent' },
            { agentId, text: `Created ${clean} from an MCP config` },
          )
          return agentId
        },

        saveCustomTool: (tool) => {
          const state = get()
          const name = cleanName(tool.name)
          if (!name || builtInIds.has(tool.id)) return
          const saved: ToolDef = { id: tool.id, name, capabilities: [...new Set(tool.capabilities)], builtIn: false }
          const exists = state.workspace.customTools.some((t) => t.id === tool.id)
          commit({
            ...state.workspace,
            customTools: exists
              ? state.workspace.customTools.map((t) => (t.id === tool.id ? saved : t))
              : [...state.workspace.customTools, saved],
          })
        },

        deleteCustomTool: (toolId) => {
          const state = get()
          if (!state.workspace.customTools.some((t) => t.id === toolId)) return
          commit({
            customTools: state.workspace.customTools.filter((t) => t.id !== toolId),
            agents: state.workspace.agents.map((a) => withTools(a, a.tools.filter((t) => t !== toolId))),
          })
        },

        replaceWorkspace: (workspace) => {
          const first = workspace.agents[0]
          commit(workspace, null, { view: 'fleet', activeAgentId: first?.id ?? '' })
        },

        setPinned: (pinned) => set({ pinned }),
        setPreview: (preview) => set({ preview }),
        setGraphShows: (graphShows) => set({ graphShows, pinned: null, preview: null }),
      }
    },
    {
      name: 'aegis-workspace',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Only the workspace and the open agent are saved. Undo history is per session.
      partialize: (s) => ({ workspace: s.workspace, activeAgentId: s.activeAgentId }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<Pick<PlaygroundState, 'workspace' | 'activeAgentId'>>
        const result = sanitizeWorkspace(saved.workspace)
        if (!result) return current
        const { agents } = result.workspace
        const active = agents.find((a) => a.id === saved.activeAgentId) ?? agents[0]
        return {
          ...current,
          workspace: result.workspace,
          activeAgentId: active?.id ?? '',
          view: agents.length === 1 ? 'agent' : 'fleet',
        }
      },
    },
  ),
)

export function useCatalog(): Catalog {
  return usePlayground(selectCatalog)
}

/** The last fix, if it was applied to the agent that is open now. */
export function useLastFix(): LastFix | null {
  return usePlayground((s) => (s.lastFix && s.lastFix.agentId === s.activeAgentId ? s.lastFix : null))
}

export function useActiveAgent(): Agent | undefined {
  return usePlayground(selectActiveAgent)
}

const EMPTY: string[] = []

/** The engine's evaluation of the open agent. */
export function useEvaluation(): Evaluation {
  const agent = useActiveAgent()
  const catalog = useCatalog()
  return useMemo(() => (agent ? evaluateAgent(agent, catalog) : evaluate(EMPTY, catalog)), [agent, catalog])
}

/** The engine's evaluation of the open agent as it was before the last fix, or null if there was no fix. */
export function useBeforeFixEvaluation(): Evaluation | null {
  const agent = useActiveAgent()
  const lastFix = useLastFix()
  const catalog = useCatalog()
  return useMemo(
    () => (agent && lastFix ? evaluate(lastFix.before.tools, catalog, agent.name, lastFix.before.revoked) : null),
    [agent, lastFix, catalog],
  )
}

/** What the graph should draw: the open agent now, or before the last fix while comparing. */
export function useGraphEvaluation(): { evaluation: Evaluation; showingBefore: boolean } {
  const now = useEvaluation()
  const before = useBeforeFixEvaluation()
  const shows = usePlayground((s) => s.graphShows)
  return shows === 'before' && before ? { evaluation: before, showingBefore: true } : { evaluation: now, showingBefore: false }
}

/** The engine's evaluation of every agent, for the fleet view. */
export function useFleet(): { agent: Agent; evaluation: Evaluation }[] {
  const agents = usePlayground((s) => s.workspace.agents)
  const catalog = useCatalog()
  return useMemo(
    () => agents.map((agent) => ({ agent, evaluation: evaluateAgent(agent, catalog) })),
    [agents, catalog],
  )
}
