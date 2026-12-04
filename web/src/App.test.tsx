import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App shell', () => {
  it('renders the empty state and the engine it loaded', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: /connect tools to a sample agent/i })).toBeInTheDocument()
    expect(screen.getByText('Engine loaded: 6 tools, 3 rules')).toBeInTheDocument()
  })
})
