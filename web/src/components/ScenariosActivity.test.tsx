import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { selectActiveAgent, usePlayground } from '@/state/playground'

const timeline = () => screen.getByRole('region', { name: 'Activity' })
const lines = () => within(timeline()).queryAllByRole('listitem').map((li) => li.children[1]?.textContent)

describe('scenarios', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('invites an empty agent to start from a scenario', async () => {
    const user = userEvent.setup()
    render(<App />)
    const findings = screen.getByRole('region', { name: 'Findings' })
    await user.click(within(findings).getByRole('button', { name: 'Meeting notes bot' }))
    expect(selectActiveAgent(usePlayground.getState())?.tools).toEqual(['slack', 'calendar'])
    expect(within(findings).getByRole('article', { name: 'Data exfiltration' })).toBeInTheDocument()
    expect(within(findings).getByRole('article', { name: 'Public leak' })).toBeInTheDocument()
  })

  it('replaces the tools from the picker, and removed permissions with them', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))
    usePlayground.getState().applyFix('exfiltration')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Scenario' }), 'Data cleanup agent')
    expect(screen.getByRole('combobox', { name: 'Scenario' })).toHaveAccessibleDescription(
      "Tidies database records and runs scripts on files. Replaces this agent's tools; you can undo it.",
    )
    await user.click(screen.getByRole('button', { name: 'Load scenario' }))
    expect(selectActiveAgent(usePlayground.getState())).toEqual({
      id: 'agent-sample',
      name: 'Sample agent',
      tools: ['postgres', 'filesystem'],
    })
    expect(screen.getByRole('article', { name: 'Destructive automation' })).toBeInTheDocument()
  })
})

describe('activity timeline', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('lists every connect, fix and undo for the open agent, newest first, with the score after', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(within(timeline()).getByText('Changes to this agent in this session will be listed here.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))
    await user.click(screen.getByRole('button', { name: 'Add Dropbox' }))
    await user.click(screen.getByRole('button', { name: 'Apply fix' }))
    await user.click(screen.getByRole('button', { name: 'Undo fix' }))

    expect(lines()).toEqual([
      'Undid: Fixed Data exfiltration by removing Send External from Gmail and Dropbox',
      'Fixed Data exfiltration by removing Send External from Gmail and Dropbox',
      'Connected Dropbox',
      'Connected Gmail',
    ])
    const items = within(timeline()).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('then risk score 1.0 with 1 attack path')
    expect(items[1]).toHaveTextContent('then risk score 0.0 with 0 attack paths')
  })

  it('keeps each agent its own timeline', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Slack' }))
    await user.click(screen.getByRole('button', { name: 'All agents' }))
    await user.click(screen.getByRole('button', { name: 'New agent' }))
    await user.keyboard('Second{Enter}')
    expect(lines()).toEqual(['Created Second'])
  })
})
