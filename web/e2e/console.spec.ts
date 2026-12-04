import { expect, test } from '@playwright/test'

// Catches what the other tests would miss on a deployed site: a script, style
// or font blocked by the Content-Security-Policy, or any other console error.
test('the main flows run without console errors or blocked resources', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP blocked ${e.blockedURI || 'inline'} (${e.violatedDirective})`),
    )
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await page.getByRole('button', { name: 'Add Gmail' }).click()
  await page.getByRole('button', { name: 'Add Slack' }).click()
  await page.getByRole('article', { name: 'Data exfiltration' }).getByRole('button', { name: 'Apply fix' }).click()

  const report = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export report' }).click()
  expect((await report).suggestedFilename()).toMatch(/\.json$/)

  await page.getByRole('button', { name: /Switch to (light|dark) theme/ }).click()
  await page.getByRole('button', { name: 'All agents' }).first().click()
  await page.getByRole('button', { name: 'Load example agents' }).click()
  await expect(page.getByRole('table')).toContainText('Support assistant (example)')

  // Fonts are self-hosted; make sure they loaded rather than fell back.
  expect(await page.evaluate(() => document.fonts.check('16px "Inter Variable"'))).toBe(true)
  expect(problems).toEqual([])
})
