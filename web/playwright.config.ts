import { defineConfig } from '@playwright/test'

// Browser tests against the production build. They use the Chrome already
// installed on the machine (channel: 'chrome'), so no browser download is needed.
// Set E2E_BASE_URL to run them against a deployed site instead of a local build.
const deployed = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: deployed ?? 'http://localhost:4173',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
  },
  webServer: deployed
    ? undefined
    : {
        command: 'npm run build && npx vite preview --port 4173 --strictPort',
        url: 'http://localhost:4173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
})
