import { expect, test, type Page } from '@playwright/test'

const commandKey = process.platform === 'darwin' ? 'Meta+k' : 'Control+k'

/** A fresh visitor: the tour starts by itself; skip it. */
async function openFresh(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Skip tour' }).click()
}

test('first visit: the tour starts by itself and is not shown again', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Tour, step 1 of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { name: 'See what it can do' })).toBeFocused()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await page.reload()
  await expect(page.getByText(/Tour, step/)).toHaveCount(0)
})

test('audit an agent, fix it, compare before and after, and undo', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Add Gmail' }).click()
  await page.getByRole('button', { name: 'Add Dropbox' }).click()

  const card = page.getByRole('article', { name: 'Data exfiltration' })
  await expect(card).toContainText('Critical')
  await expect(page.locator('.react-flow__edge.aegis-edge--danger')).toHaveCount(4)

  await card.getByRole('button', { name: 'Apply fix' }).click()
  const notice = page.getByRole('status').filter({ hasText: 'Fixed Data exfiltration' })
  await expect(notice).toContainText('by removing Send External from Gmail and Dropbox')
  await expect(page.locator('.react-flow__edge.aegis-edge--danger')).toHaveCount(0)
  await expect(page.getByRole('table', { name: 'Before and after the fix' })).toContainText('Risk score1.00.0')

  await page.getByRole('button', { name: 'Before fix' }).click()
  await expect(page.locator('.react-flow__edge.aegis-edge--danger')).toHaveCount(4)
  await expect(page.getByText('Showing the agent before the fix: risk score 1.0, 1 attack path.')).toBeVisible()

  await page.getByRole('button', { name: 'Undo fix' }).click()
  await expect(card).toBeVisible()
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText(
    'Undid: Fixed Data exfiltration by removing Send External from Gmail and Dropbox',
  )
})

test('the workspace survives a reload', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Add Slack' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Remove Slack' })).toBeVisible()
})

test('import an MCP config into the fleet without keeping secrets', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'All agents' }).first().click()
  await page.getByRole('button', { name: 'Import MCP config' }).click()
  await page.getByRole('textbox', { name: 'Config file contents' }).fill(
    JSON.stringify({
      mcpServers: {
        gmail: { command: 'npx', args: ['-y', 'gmail-mcp'], env: { TOKEN: 'e2e-SECRET' } },
        hooks: { command: 'hooks-mcp', args: ['--key', 'e2e-SECRET'] },
      },
    }),
  )
  await page.getByRole('button', { name: 'Read config' }).click()
  await page.locator('li', { has: page.getByRole('heading', { name: 'hooks' }) }).getByLabel('Write Public').check()
  await page.getByRole('button', { name: 'Create agent' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Imported agent' })).toBeVisible()
  await expect(page.getByRole('article', { name: 'Public leak' })).toBeVisible()
  expect(await page.content()).not.toContain('e2e-SECRET')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('e2e-SECRET')
})

test('a share link opens the same agent in a new tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openFresh(page)
  await page.getByRole('button', { name: 'Add Gmail' }).click()
  await page.getByRole('button', { name: 'Apply fix' }).click()
  await page.getByRole('button', { name: 'Copy share link' }).click()
  await expect(page.getByText('Link copied.')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const other = await context.newPage()
  await other.goto(link)
  await expect(other.getByRole('heading', { level: 1, name: 'Shared agent' })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Restore Gmail permissions' })).toBeVisible()
  expect(new URL(other.url()).hash).toBe('')
})

test('everything is reachable from the command menu', async ({ page }) => {
  // Start dark (the page follows the system theme), so switching to light is a real change.
  await page.emulateMedia({ colorScheme: 'dark' })
  await openFresh(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('heading', { level: 1, name: 'Sample agent' })).toBeVisible()
  await page.keyboard.press(commandKey)
  await expect(page.getByRole('combobox', { name: 'Search commands' })).toBeFocused()
  await page.keyboard.type('everything')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Commands' })).toBeHidden()
  await expect(page.getByRole('article', { name: 'Destructive automation' })).toBeVisible()

  await page.keyboard.press(commandKey)
  await page.keyboard.type('light theme')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Commands' })).toBeHidden()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  // Nothing matching: the menu says so and stays open.
  await page.keyboard.press(commandKey)
  await page.keyboard.type('light theme')
  await expect(page.getByText('No commands match.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Commands' })).toBeHidden()
})
