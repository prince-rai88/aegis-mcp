import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * axe-core with the WCAG 2.1 A and AA rules. Reduced motion is on and the
 * mouse is moved away first, so colours are measured at rest, not mid-transition.
 */
async function violations(page: Page) {
  await page.mouse.move(0, 0)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ') + ' ' + (n.failureSummary ?? '')).join(', ')})`)
}

for (const theme of ['dark', 'light'] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript((t) => {
        localStorage.setItem('aegis-theme', t)
        localStorage.setItem('aegis-tour-done', '1')
      }, theme)
    })

    test('agent with findings, a fix preview and the fix options open', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Add Gmail' }).click()
      await page.getByRole('button', { name: 'Add Slack' }).click()
      await page.getByRole('button', { name: 'Add Postgres' }).click()
      await page.getByRole('button', { name: 'Add Filesystem' }).click()
      await page.getByRole('article', { name: 'Data exfiltration' }).getByRole('button', { name: /Other fixes/ }).click()
      expect(await violations(page)).toEqual([])
    })

    test('after a fix, with the before/after comparison', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Add Gmail' }).click()
      await page.getByRole('button', { name: 'Apply fix' }).click()
      await page.getByRole('button', { name: 'Before fix' }).click()
      expect(await violations(page)).toEqual([])
    })

    test('fleet with examples and the MCP import form', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'All agents' }).first().click()
      await page.getByRole('button', { name: 'Load example agents' }).click()
      await page.getByRole('button', { name: 'Import MCP config' }).click()
      expect(await violations(page)).toEqual([])
    })

    test('command menu and tour', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1, name: 'Sample agent' })).toBeVisible()
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
      await expect(page.getByRole('combobox', { name: 'Search commands' })).toBeFocused()
      expect(await violations(page)).toEqual([])
      await page.keyboard.type('tour')
      await page.keyboard.press('Enter')
      await expect(page.getByText('Tour, step 1 of 4')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  })
}
