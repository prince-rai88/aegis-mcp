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

interface PlaygroundState extends Snapshot {
  past: Snapshot[]
  connect: (toolId: string) => void
  disconnect: (toolId: string) => void
  /** Apply the engine's disconnect fix for a rule. Returns the tools removed, or null if the rule isn't firing. */
  applyFix: (ruleId: string) => string[] | null
  undo: () => void
  reset: () => void
}

const initial: Snapshot & { past: Snapshot[] } = { connected: [], lastFix: null, past: [] }

/** Keep connected tools in registry order, so the UI is stable regardless of click order. */
function inRegistryOrder(toolIds: string[]): string[] {
  return listTools().filter((toolId) => toolIds.includes(toolId))
}

export const usePlayground = create<PlaygroundState>()((set, get) => {
  const commit = (next: Snapshot) => {
    const { connected, lastFix, past } = get()
    set({ ...next, past: [...past, { connected, lastFix }] })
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
      set({ ...previous, past: past.slice(0, -1) })
    },

    reset: () => set(initial),
  }
})

export function useEvaluation(): Evaluation {
  const connected = usePlayground((s) => s.connected)
  return useMemo(() => evaluate(connected), [connected])
}
