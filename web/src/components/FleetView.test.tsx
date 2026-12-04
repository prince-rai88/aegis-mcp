import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { usePlayground } from '@/state/playground'

describe('fleet view', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('lists every agent, worst first, with engine findings', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'All agents' }))
    await user.click(screen.getByRole('button', { name: 'Load example agents' }))

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    const names = rows.map((r) => within(r).getByRole('rowheader').textContent)
    // Meeting notes bot: exfiltration + public-leak (1.0, 1 critical, 2 findings) outranks
    // Support assistant (1.0, 1 critical, 1 finding); then destructive (0.6); then clear and empty.
    expect(names).toEqual([
      'Meeting notes bot (example)',
      'Support assistant (example)',
      'Data cleanup agent (example)',
      'Sample agent',
      'Scheduling helper (example)',
    ])
    expect(within(rows[0]!).getByText('1 critical')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('1 high')).toBeInTheDocument()
    expect(within(rows[4]!).getByText('None found')).toBeInTheDocument()
    expect(within(rows[3]!).getByText('Not checked yet')).toBeInTheDocument()

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    expect(within(summary).getByText('Agents with critical findings').nextSibling).toHaveTextContent('2')
    expect(within(summary).getByText('Open findings').nextSibling).toHaveTextContent('4')
  })

  it('creates, opens, renames and deletes an agent by keyboard', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'All agents' }))
    await user.click(screen.getByRole('button', { name: 'New agent' }))
    await user.keyboard('HR assistant{Enter}')

    expect(screen.getByRole('heading', { level: 1, name: 'HR assistant' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))

    await user.click(screen.getByRole('button', { name: 'Rename HR assistant' }))
    await user.keyboard('{Control>}a{/Control}People team assistant{Enter}')
    expect(screen.getByRole('heading', { level: 1, name: 'People team assistant' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'All agents' }))
    const row = screen.getByRole('rowheader', { name: 'People team assistant' }).closest('tr')!
    expect(within(row).getByText('1 critical')).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'People team assistant' }))
    await user.click(screen.getByRole('button', { name: 'Delete People team assistant' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Agents' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'People team assistant' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('rowheader', { name: 'People team assistant' })).toBeInTheDocument()
  })

  it('saves the workspace in this browser', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Slack' }))
    const saved = JSON.parse(localStorage.getItem('aegis-workspace') ?? '{}')
    expect(saved.state.workspace.agents[0].tools).toEqual(['slack'])
    expect(saved.state.past).toBeUndefined()
  })
})
