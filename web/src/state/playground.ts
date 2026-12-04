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
import { evaluate, makeCatalog, planDisconnectFix, type Catalog, type Evaluation, type ToolDef } from '@/engine/adapter'
import {
  DEFAULT_AGENT_ID,
  cleanName,
  defaultWorkspace,
  exampleAgents,
  newId,
  sanitizeWorkspace,
  type Agent,
  type Workspace,
} from './workspace'

export type { Agent, Workspace }

export interface LastFix {
  agentId: string
  ruleId: string
  removed: string[]
  scoreBefore: number
  pathsBefore: number
}

/**
 * What the graph emphasises. `node`: a node and its neighbours. `path`: the
 * tools and capabilities of one finding. `fix`: what that finding's fix removes.
 */
export type GraphFocus = { kind: 'node'; id: string } | { kind: 'path'; ruleId: string } | { kind: 'fix'; ruleId: string }

export type View = 'fleet' | 'agent'

interface Snapshot {
  workspace: Workspace
  lastFix: LastFix | null
}

interface PlaygroundState extends Snapshot {
  activeAgentId: string
  view: View
  past: Snapshot[]
  /** Selection the user made (clicked node, "Highlight path"). */
  pinned: GraphFocus | null
  /** Transient emphasis while hovering or focusing a finding. Wins over `pinned`. */
  preview: GraphFocus | null

  connect: (toolId: string) => void
  disconnect: (toolId: string) => void
  /** Apply the engine's disconnect fix for a rule. Returns the tools removed, or null if the rule isn't firing. */
  applyFix: (ruleId: string) => string[] | null
  undo: () => void
  reset: () => void

  openAgent: (agentId: string) => void
  showFleet: () => void
  createAgent: (name: string, tools?: string[]) => string | null
  renameAgent: (agentId: string, name: string) => void
  deleteAgent: (agentId: string) => void
  loadExamples: () => void

  /** Add a custom tool, or update one with the same ID. */
  saveCustomTool: (tool: ToolDef) => void
  /** Remove a custom tool from the catalog and from every agent. */
  deleteCustomTool: (toolId: string) => void
  /** Replace the workspace (undoable). */
  replaceWorkspace: (workspace: Workspace) => void

  setPinned: (focus: GraphFocus | null) => void
  setPreview: (focus: GraphFocus | null) => void
}

type Data = Pick<PlaygroundState, 'workspace' | 'lastFix' | 'activeAgentId' | 'view' | 'past' | 'pinned' | 'preview'>

const initialData = (): Data => ({
  workspace: defaultWorkspace(),
  lastFix: null,
  activeAgentId: DEFAULT_AGENT_ID,
  view: 'agent',
  past: [],
  pinned: null,
  preview: null,
})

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

export const usePlayground = create<PlaygroundState>()(
  persist(
    (set, get) => {
      /** Record an undo step and apply a new workspace. Graph emphasis is cleared: it may point at things that are gone. */
      const commit = (workspace: Workspace, lastFix: LastFix | null = null, extra: Partial<Data> = {}) => {
        const { workspace: before, lastFix: lastBefore, past } = get()
        set({
          workspace,
          lastFix,
          past: [...past, { workspace: before, lastFix: lastBefore }],
          pinned: null,
          preview: null,
          ...extra,
        })
      }

      const updateActiveTools = (update: (tools: string[], catalog: Catalog) => string[] | null) => {
        const state = get()
        const agent = selectActiveAgent(state)
        if (!agent) return
        const catalog = selectCatalog(state)
        const tools = update(agent.tools, catalog)
        if (!tools) return
        const ordered = catalog.tools.map((t) => t.id).filter((id) => tools.includes(id))
        commit({
          ...state.workspace,
          agents: state.workspace.agents.map((a) => (a.id === agent.id ? { ...a, tools: ordered } : a)),
        })
      }

      return {
        ...initialData(),

        connect: (toolId) =>
          updateActiveTools((tools, catalog) =>
            !Object.hasOwn(catalog.registry, toolId) || tools.includes(toolId) ? null : [...tools, toolId],
          ),

        disconnect: (toolId) =>
          updateActiveTools((tools) => (tools.includes(toolId) ? tools.filter((t) => t !== toolId) : null)),

        applyFix: (ruleId) => {
          const state = get()
          const agent = selectActiveAgent(state)
          if (!agent) return null
          const catalog = selectCatalog(state)
          const plan = planDisconnectFix(agent.tools, ruleId, catalog)
          if (!plan) return null
          const before = evaluate(agent.tools, catalog)
          commit(
            {
              ...state.workspace,
              agents: state.workspace.agents.map((a) => (a.id === agent.id ? { ...a, tools: plan.after.tools } : a)),
            },
            { agentId: agent.id, ruleId, removed: plan.removed, scoreBefore: before.score, pathsBefore: before.paths.length },
          )
          return plan.removed
        },

        undo: () => {
          const { past, activeAgentId } = get()
          const previous = past[past.length - 1]
          if (!previous) return
          const agentStillThere = previous.workspace.agents.some((a) => a.id === activeAgentId)
          set({
            ...previous,
            past: past.slice(0, -1),
            pinned: null,
            preview: null,
            ...(agentStillThere ? {} : { view: 'fleet' as const }),
          })
        },

        reset: () => set(initialData()),

        openAgent: (agentId) => {
          if (!get().workspace.agents.some((a) => a.id === agentId)) return
          set({ activeAgentId: agentId, view: 'agent', pinned: null, preview: null })
        },

        showFleet: () => set({ view: 'fleet', pinned: null, preview: null }),

        createAgent: (name, tools = []) => {
          const clean = cleanName(name)
          if (!clean) return null
          const state = get()
          const catalog = selectCatalog(state)
          const id = newId('agent')
          const known = catalog.tools.map((t) => t.id).filter((t) => tools.includes(t))
          commit({ ...state.workspace, agents: [...state.workspace.agents, { id, name: clean, tools: known }] })
          return id
        },

        renameAgent: (agentId, name) => {
          const clean = cleanName(name)
          const state = get()
          if (!clean || !state.workspace.agents.some((a) => a.id === agentId)) return
          commit({
            ...state.workspace,
            agents: state.workspace.agents.map((a) => (a.id === agentId ? { ...a, name: clean } : a)),
          })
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
            agents: state.workspace.agents.map((a) => ({ ...a, tools: a.tools.filter((t) => t !== toolId) })),
          })
        },

        replaceWorkspace: (workspace) => {
          const first = workspace.agents[0]
          commit(workspace, null, {
            view: workspace.agents.length === 1 && first ? 'agent' : 'fleet',
            activeAgentId: first?.id ?? '',
          })
        },

        setPinned: (pinned) => set({ pinned }),
        setPreview: (preview) => set({ preview }),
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
  const tools = agent?.tools ?? EMPTY
  const name = agent?.name
  return useMemo(() => evaluate(tools, catalog, name), [tools, catalog, name])
}

/** The engine's evaluation of every agent, for the fleet view. */
export function useFleet(): { agent: Agent; evaluation: Evaluation }[] {
  const agents = usePlayground((s) => s.workspace.agents)
  const catalog = useCatalog()
  return useMemo(
    () => agents.map((agent) => ({ agent, evaluation: evaluate(agent.tools, catalog, agent.name) })),
    [agents, catalog],
  )
}
