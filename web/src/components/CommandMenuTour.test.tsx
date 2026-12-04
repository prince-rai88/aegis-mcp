import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { selectActiveAgent, TOUR_DONE_KEY, usePlayground } from '@/state/playground'

const shortcut = navigator.platform.includes('Mac') ? '{Meta>}k{/Meta}' : '{Control>}k{/Control}'

describe('command menu', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('opens with Ctrl/Cmd+K, filters, and runs a command with Enter', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard(shortcut)
    const dialog = screen.getByRole('dialog', { name: 'Commands' })
    const search = within(dialog).getByRole('combobox', { name: 'Search commands' })
    expect(search).toHaveFocus()

    await user.keyboard('add gma')
    const options = within(dialog).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Add Gmail'])
    expect(search).toHaveAttribute('aria-activedescendant', options[0]!.id)
    await user.keyboard('{Enter}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(selectActiveAgent(usePlayground.getState())?.tools).toEqual(['gmail'])
  })

  it('moves through results with the arrow keys and says when nothing matches', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Commands' }))
    await user.keyboard('scenario')
    const dialog = screen.getByRole('dialog', { name: 'Commands' })
    const options = () => within(dialog).getAllByRole('option')
    expect(options()[0]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    expect(options()[1]).toHaveAttribute('aria-selected', 'true')
    expect(options()[1]).toHaveTextContent('Load scenario: Meeting notes bot')
    await user.keyboard('{Enter}')
    expect(selectActiveAgent(usePlayground.getState())?.tools).toEqual(['slack', 'calendar'])

    await user.keyboard(shortcut)
    await user.keyboard('zzz')
    expect(within(screen.getByRole('dialog', { name: 'Commands' })).getByText('No commands match.')).toBeInTheDocument()
  })
})

describe('guided tour', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('walks through four steps, highlighting each area, and is remembered when finished', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard(shortcut)
    await user.keyboard('tour{Enter}')

    const tour = () => screen.getByRole('region', { name: /Give the agent tools|See what it can do|Fix what is flagged|Audit every agent/ })
    expect(tour()).toHaveTextContent('Tour, step 1 of 4')
    expect(screen.getByRole('region', { name: 'Tools' })).toHaveClass('aegis-tour-target')

    await user.click(within(tour()).getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'See what it can do' })).toHaveFocus()
    expect(screen.getByRole('region', { name: 'Capability graph' })).toHaveClass('aegis-tour-target')
    expect(screen.getByRole('region', { name: 'Tools' })).not.toHaveClass('aegis-tour-target')

    await user.click(within(tour()).getByRole('button', { name: 'Next' }))
    await user.click(within(tour()).getByRole('button', { name: 'Next' }))
    expect(tour()).toHaveTextContent('Tour, step 4 of 4')
    await user.click(within(tour()).getByRole('button', { name: 'Finish' }))

    expect(screen.queryByText(/Tour, step/)).not.toBeInTheDocument()
    expect(localStorage.getItem(TOUR_DONE_KEY)).toBe('1')
  })

  it('can be skipped with Skip tour or Escape', async () => {
    const user = userEvent.setup()
    render(<App />)
    usePlayground.getState().startTour()
    await user.click(await screen.findByRole('button', { name: 'Skip tour' }))
    expect(screen.queryByText(/Tour, step/)).not.toBeInTheDocument()

    usePlayground.getState().startTour()
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByText(/Tour, step/)).not.toBeInTheDocument()
  })
})
