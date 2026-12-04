import { describe, expect, it } from 'vitest'
import { useTheme } from './theme'

describe('theme', () => {
  it('switches the theme on the page and remembers it', () => {
    useTheme.getState().setTheme('dark')
    useTheme.getState().toggleTheme()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('aegis-theme')).toBe('light')
    useTheme.getState().toggleTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
