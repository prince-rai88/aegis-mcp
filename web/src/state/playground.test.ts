import { beforeEach, describe, expect, it } from 'vitest'
import { usePlayground } from './playground'

const state = () => usePlayground.getState()

describe('playground state', () => {
  beforeEach(() => state().reset())

  it('connects tools once, in registry order, and ignores unknown IDs', () => {
    state().connect('slack')
    state().connect('gmail')
    state().connect('gmail')
    state().connect('nope')
    expect(state().connected).toEqual(['gmail', 'slack'])
    expect(state().past).toHaveLength(2)
  })

  it('applies the disconnect fix and records what it changed', () => {
    state().connect('gmail')
    state().connect('dropbox')
    expect(state().applyFix('exfiltration')?.sort()).toEqual(['dropbox', 'gmail'])
    expect(state().connected).toEqual([])
    expect(state().lastFix).toMatchObject({ ruleId: 'exfiltration', scoreBefore: 1, pathsBefore: 1 })
  })

  it('does nothing for a rule that is not firing', () => {
    state().connect('slack')
    expect(state().applyFix('exfiltration')).toBeNull()
    expect(state().connected).toEqual(['slack'])
    expect(state().past).toHaveLength(1)
  })

  it('undoes fixes, connects and disconnects step by step', () => {
    state().connect('calendar')
    state().connect('slack')
    state().applyFix('public-leak')
    expect(state().connected).toEqual(['calendar'])

    state().undo()
    expect(state().connected).toEqual(['slack', 'calendar'])
    expect(state().lastFix).toBeNull()

    state().disconnect('calendar')
    state().undo()
    state().undo()
    state().undo()
    expect(state().connected).toEqual([])
    state().undo()
    expect(state().connected).toEqual([])
  })

  it('clears the fix note on the next change', () => {
    state().connect('gmail')
    state().applyFix('exfiltration')
    state().connect('slack')
    expect(state().lastFix).toBeNull()
  })
})
