import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { usePlayground } from './state/playground'

/** Press Tab until the named button has focus, proving it is reachable by keyboard. */
async function tabTo(user: UserEvent, name: string | RegExp): Promise<HTMLElement> {
  for (let i = 0; i < 80; i++) {
    await user.tab()
    const active = document.activeElement as HTMLElement | null
    if (active?.tagName === 'BUTTON') {
      const label = active.getAttribute('aria-label') ?? active.textContent ?? ''
      if (typeof name === 'string' ? label === name : name.test(label)) return active
    }
  }
  throw new Error(`Could not reach "${String(name)}" with Tab`)
}

const liveRegion = () => document.querySelector('[aria-live="polite"]')

describe('the demo works by keyboard', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    document.body.focus()
  })

  it('shows the empty state first', () => {
    render(<App />)
    expect(screen.getByText(/add a tool from the library/i)).toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Risk score 0.0. 0 attack paths.')
  })

  it('connect, find, fix, undo: all from the keyboard', async () => {
    const user = userEvent.setup()
    render(<App />)

    // Connect Gmail and Dropbox.
    await tabTo(user, 'Add Gmail')
    await user.keyboard('{Enter}')
    await tabTo(user, 'Add Dropbox')
    await user.keyboard(' ')
    expect(liveRegion()).toHaveTextContent('Risk score 1.0, critical. 1 attack path.')

    const findings = screen.getByRole('region', { name: 'Findings' })
    const card = within(findings).getByRole('article', { name: 'Data exfiltration' })
    expect(within(card).getByText('Critical')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Apply fix' })).toHaveAccessibleDescription(
      'Recommended fix: Remove Send External from Gmail and Dropbox. Simulation Gmail and Dropbox stay connected without this permission. Risk score 1.0 to 0.0. Removing one permission is a simulation. Enforcing it needs a narrower scope in the integration, such as a read-only OAuth scope.',
    )

    // The other fixes, including the MCP server's disconnect, are one key away.
    const others = await tabTo(user, 'Other fixes (2)')
    await user.keyboard('{Enter}')
    expect(others).toHaveAttribute('aria-expanded', 'true')
    expect(within(card).getByRole('button', { name: 'Apply: Disconnect Gmail and Dropbox' })).toBeVisible()
    expect(within(card).getByText(/The agent is left with no tools/)).toBeVisible()

    // Explain opens and closes from the keyboard.
    const explain = await tabTo(user, 'Explain')
    await user.keyboard('{Enter}')
    expect(explain).toHaveAttribute('aria-expanded', 'true')
    expect(within(card).getByText('Example scenario')).toBeVisible()

    // Apply the recommended fix: both tools stay, the score drops, focus lands on the result.
    await tabTo(user, 'Apply fix')
    await user.keyboard('{Enter}')
    expect(liveRegion()).toHaveTextContent('Risk score 0.0. 0 attack paths.')
    const notice = within(findings).getByRole('status')
    expect(notice).toHaveFocus()
    expect(notice).toHaveTextContent('Fixed Data exfiltration by removing Send External from Gmail and Dropbox.')
    expect(screen.getByText('was 1.0 before the fix')).toBeInTheDocument()
    const removedTile = within(screen.getByRole('region', { name: 'Summary' })).getByText('Permissions removed').parentElement!
    expect(removedTile).toHaveTextContent('Permissions removed2from Gmail and Dropbox')
    expect(screen.getByRole('button', { name: 'Remove Gmail' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore Gmail permissions' })).toBeInTheDocument()

    // Undo from the notice restores both tools and the finding.
    await tabTo(user, /Undo fix/)
    await user.keyboard('{Enter}')
    expect(liveRegion()).toHaveTextContent('Risk score 1.0, critical. 1 attack path.')
    expect(screen.getByRole('button', { name: 'Remove Gmail' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Findings' })).toHaveFocus()

    // Ctrl/Cmd+Z undoes the last connect.
    await user.keyboard(navigator.platform.includes('Mac') ? '{Meta>}z{/Meta}' : '{Control>}z{/Control}')
    expect(screen.getByRole('button', { name: 'Add Dropbox' })).toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Risk score 1.0, critical. 1 attack path.')
  })

  it('reports the clear state without claiming the agent is safe', async () => {
    const user = userEvent.setup()
    render(<App />)
    await tabTo(user, 'Add Slack')
    await user.keyboard('{Enter}')
    expect(screen.getByText('No toxic combination found by these 3 rules.')).toBeInTheDocument()
    expect(screen.queryByText(/\bsafe\b/i)).not.toBeInTheDocument()
  })

  it('marks dangerous permissions with text, not colour alone', async () => {
    const user = userEvent.setup()
    render(<App />)
    await tabTo(user, 'Add Calendar')
    await user.keyboard('{Enter}')
    await tabTo(user, 'Add Slack')
    await user.keyboard('{Enter}')
    const slackPermissions = screen.getByRole('list', { name: 'Slack permissions' })
    expect(within(slackPermissions).getAllByText('(part of an attack path)')).toHaveLength(2)
    expect(screen.getByRole('article', { name: 'Public leak' })).toHaveTextContent('High')
  })
})
