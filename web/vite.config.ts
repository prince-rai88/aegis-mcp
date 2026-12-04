/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

// The playground runs the real Aegis engine, imported straight from the server
// source. Only the browser-safe files in this folder may be imported; see
// src/engine/imports.test.ts.
const engineDir = fileURLToPath(new URL('../src/modules/governance', import.meta.url))
const srcDir = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@engine': engineDir,
      '@': srcDir,
    },
  },
  server: {
    // The engine lives outside web/, which Vite's dev server refuses to serve by default.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), engineDir] },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Browser tests in e2e/ run with Playwright (npm run test:e2e), not Vitest.
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
