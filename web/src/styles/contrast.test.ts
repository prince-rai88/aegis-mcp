// @vitest-environment node
/** WCAG contrast for the design tokens in tokens.css, in both themes (spec §7, §9). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

function theme(name: 'dark' | 'light'): Record<string, string> {
  const block = css.match(new RegExp(`\\[data-theme='${name}'\\]\\s*\\{([^}]*)\\}`))?.[1]
  if (!block) throw new Error(`No ${name} theme block in tokens.css`)
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const SURFACES = ['background', 'surface', 'surface-muted']
const TEXT = ['text', 'muted-text', 'accent', 'critical', 'high', 'clear']

describe.each(['dark', 'light'] as const)('%s theme', (name) => {
  const t = theme(name)
  const get = (token: string) => {
    const value = t[token]
    if (!value) throw new Error(`Missing --${token} in ${name} theme`)
    return value
  }

  it.each(TEXT.flatMap((fg) => SURFACES.map((bg) => [fg, bg])))('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(get(fg), get(bg))).toBeGreaterThanOrEqual(4.5)
  })

  it('on-accent text on accent is at least 4.5:1', () => {
    expect(contrast(get('on-accent'), get('accent'))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(SURFACES)('control border and focus ring on %s are at least 3:1', (bg) => {
    expect(contrast(get('border-strong'), get(bg))).toBeGreaterThanOrEqual(3)
    expect(contrast(get('accent'), get(bg))).toBeGreaterThanOrEqual(3)
  })
})
