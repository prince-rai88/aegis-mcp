import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { evaluate, planFixes } from '@/engine/adapter'
import { selectActiveAgent, usePlayground } from '@/state/playground'

describe('least-privilege simulation', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('gmail + dropbox, Send External removed from both: score 0, both stay connected', () => {
    const option = planFixes(evaluate(['gmail', 'dropbox']), 'exfiltration').find((o) => o.id === 'revoke:SEND_EXTERNAL')!
    expect(option.tools).toEqual(['gmail', 'dropbox'])
    expect(option.after.score).toBe(0)
    expect(option.after.paths).toEqual([])
    expect(option.after.tools).toEqual(['gmail', 'dropbox'])

    // The same through the app state.
    const state = usePlayground.getState()
    state.connect('gmail')
    state.connect('dropbox')
    state.applyFix('exfiltration', 'revoke:SEND_EXTERNAL')
    expect(selectActiveAgent(usePlayground.getState())).toMatchObject({
      tools: ['gmail', 'dropbox'],
      revoked: { gmail: ['SEND_EXTERNAL'], dropbox: ['SEND_EXTERNAL'] },
    })
  })

  it('labels a removed permission as a simulation, and a disconnect as not', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))
    const card = screen.getByRole('article', { name: 'Data exfiltration' })
    expect(within(card).getByRole('button', { name: 'Apply fix' })).toHaveAccessibleDescription(
      /^Recommended fix: Remove Send External from Gmail\. Simulation /,
    )
    await user.click(within(card).getByRole('button', { name: /Other fixes/ }))
    const option = (name: string) => within(card).getByRole('button', { name }).closest('li')!
    expect(within(option('Apply: Remove Read Private Data from Gmail')).getByText('Simulation')).toBeInTheDocument()
    expect(within(option('Apply: Disconnect Gmail')).queryByText('Simulation')).not.toBeInTheDocument()
  })
})

describe('before and after a fix', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('compares the agent before and after, in a table and on the graph', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))
    await user.click(screen.getByRole('button', { name: 'Add Dropbox' }))
    expect(screen.queryByRole('group', { name: 'Compare with before the fix' })).not.toBeInTheDocument()

    const card = screen.getByRole('article', { name: 'Data exfiltration' })
    await user.click(within(card).getByRole('button', { name: /Other fixes/ }))
    await user.click(within(card).getByRole('button', { name: 'Apply: Disconnect Gmail and Dropbox' }))

    const table = screen.getByRole('table', { name: 'Before and after the fix' })
    const row = (name: string) =>
      within(table)
        .getByRole('rowheader', { name })
        .closest('tr')!
        .textContent!.replace(name, '')
    expect(row('Risk score')).toBe('1.00.0')
    expect(row('Attack paths')).toBe('10')
    expect(row('Tools connected')).toBe('20')
    expect(row('Permissions removed')).toBe('00')

    const graph = screen.getByRole('region', { name: 'Capability graph' })
    const toggle = within(graph).getByRole('group', { name: 'Compare with before the fix' })
    expect(within(toggle).getByRole('button', { name: 'After fix' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(toggle).getByRole('button', { name: 'Before fix' }))
    expect(within(toggle).getByRole('button', { name: 'Before fix' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(graph).getByText('Showing the agent before the fix: risk score 1.0, 1 attack path.')).toBeInTheDocument()
    expect(await within(graph).findByText('Gmail', { selector: '.react-flow__node *' })).toBeInTheDocument()
    expect(graph.querySelectorAll('.react-flow__edge.aegis-edge--danger').length).toBeGreaterThan(0)

    // The next change goes back to the agent as it is now.
    await user.click(within(toggle).getByRole('button', { name: 'After fix' }))
    expect(within(graph).queryByText('Gmail', { selector: '.react-flow__node *' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Undo fix/ }))
    expect(screen.queryByRole('group', { name: 'Compare with before the fix' })).not.toBeInTheDocument()
  })
})
