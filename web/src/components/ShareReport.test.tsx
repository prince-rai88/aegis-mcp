import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { selectActiveAgent, usePlayground } from '@/state/playground'

describe('share link and report (UI)', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })
  afterEach(() => history.replaceState(null, '', '/'))

  it('copies a link that opens the same agent', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Gmail' }))
    await user.click(screen.getByRole('button', { name: 'Apply fix' }))
    await user.click(screen.getByRole('button', { name: 'Copy share link' }))
    expect(screen.getByText('Link copied.')).toBeInTheDocument()
    const link = await navigator.clipboard.readText()
    expect(link).toMatch(/#share=1&tools=gmail&removed=gmail\.SEND_EXTERNAL$/)
  })

  it('opens a shared agent from the address, ignores unknown entries and cleans the address', async () => {
    history.replaceState(null, '', '/#share=1&tools=calendar,slack,nope')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Shared agent' })).toBeInTheDocument()
    expect(selectActiveAgent(usePlayground.getState())?.tools).toEqual(['slack', 'calendar'])
    expect(screen.getByText('Opened a shared agent from a link. Ignored 1 unknown entry in the link.')).toBeInTheDocument()
    expect(window.location.hash).toBe('')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Opened a shared agent/)).not.toBeInTheDocument()
  })

  it('downloads a report of the open agent', async () => {
    const blobs: Blob[] = []
    URL.createObjectURL = vi.fn((blob: Blob) => (blobs.push(blob), 'blob:x'))
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Add Dropbox' }))
    await user.click(screen.getByRole('button', { name: 'Export report' }))
    expect(screen.getByText('Report downloaded.')).toBeInTheDocument()
    const report = JSON.parse(await blobs[0]!.text())
    expect(report).toMatchObject({ format: 'aegis-report', agent: 'Sample agent', riskScore: 1 })
    click.mockRestore()
  })
})
