/**
 * Playground state: which tools the sample agent has, plus an undo stack.
 * Everything the UI shows is derived from `connected` by the real engine
 * (see useEvaluation), so state never drifts from what the engine says.
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import { evaluate, isKnownTool, listTools, planDisconnectFix, type Evaluation } from '@/engine/adapter'

export interface LastFix {
  ruleId: string
  removed: string[]
  scoreBefore: number
  pathsBefore: number
}

interface Snapshot {
  connected: string[]
  lastFix: LastFix | null
}

/**
 * What the graph emphasises. `node`: a node and its neighbours. `path`: the
 * tools and capabilities of one finding. `fix`: what that finding's fix removes.
 */
export type GraphFocus = { kind: 'node'; id: string } | { kind: 'path'; ruleId: string } | { kind: 'fix'; ruleId: string }

interface PlaygroundState extends Snapshot {
  past: Snapshot[]
  /** Selection the user made (clicked node, "Highlight path"). */
  pinned: GraphFocus | null
  /** Transient emphasis while hovering or focusing a finding. Wins over `pinned`. */
  preview: GraphFocus | null
  setPinned: (focus: GraphFocus | null) => void
  setPreview: (focus: GraphFocus | null) => void
  connect: (toolId: string) => void
  disconnect: (toolId: string) => void
  /** Apply the engine's disconnect fix for a rule. Returns the tools removed, or null if the rule isn't firing. */
  applyFix: (ruleId: string) => string[] | null
  undo: () => void
  reset: () => void
}

const initial: Snapshot & Pick<PlaygroundState, 'past' | 'pinned' | 'preview'> = {
  connected: [],
  lastFix: null,
  past: [],
  pinned: null,
  preview: null,
}

/** Keep connected tools in registry order, so the UI is stable regardless of click order. */
function inRegistryOrder(toolIds: string[]): string[] {
  return listTools().filter((toolId) => toolIds.includes(toolId))
}

export const usePlayground = create<PlaygroundState>()((set, get) => {
  const commit = (next: Snapshot) => {
    const { connected, lastFix, past } = get()
    // The tools change, so any graph emphasis may point at things that are gone.
    set({ ...next, past: [...past, { connected, lastFix }], pinned: null, preview: null })
  }

  return {
    ...initial,

    connect: (toolId) => {
      const { connected } = get()
      if (!isKnownTool(toolId) || connected.includes(toolId)) return
      commit({ connected: inRegistryOrder([...connected, toolId]), lastFix: null })
    },

    disconnect: (toolId) => {
      const { connected } = get()
      if (!connected.includes(toolId)) return
      commit({ connected: connected.filter((t) => t !== toolId), lastFix: null })
    },

    applyFix: (ruleId) => {
      const { connected } = get()
      const plan = planDisconnectFix(connected, ruleId)
      if (!plan) return null
      const before = evaluate(connected)
      commit({
        connected: plan.after.tools,
        lastFix: { ruleId, removed: plan.removed, scoreBefore: before.score, pathsBefore: before.paths.length },
      })
      return plan.removed
    },

    undo: () => {
      const { past } = get()
      const previous = past[past.length - 1]
      if (!previous) return
      set({ ...previous, past: past.slice(0, -1), pinned: null, preview: null })
    },

    setPinned: (pinned) => set({ pinned }),
    setPreview: (preview) => set({ preview }),

    reset: () => set(initial),
  }
})

export function useEvaluation(): Evaluation {
  const connected = usePlayground((s) => s.connected)
  return useMemo(() => evaluate(connected), [connected])
}
