// @vitest-environment node
/**
 * Guards the browser bundle against server-only code. The web app may import
 * only these engine files, and they in turn may import only each other.
 * governance.tools/module/prompts pull in NitroStack, Groq and node:crypto.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ALLOWED_ENGINE_FILES = ['capability', 'policies', 'detector', 'graph', 'remediation']
const webSrc = fileURLToPath(new URL('..', import.meta.url))
const engineDir = fileURLToPath(new URL('../../../src/modules/governance', import.meta.url))

function specifiers(file: string): string[] {
  const source = readFileSync(file, 'utf8')
  const pattern = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g
  return [...source.matchAll(pattern)].map((m) => m[1] ?? m[2] ?? m[3] ?? '')
}

function appFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'test' ? [] : appFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

const isServerOnly = (spec: string) =>
  spec.startsWith('node:') || spec.startsWith('@nitrostack') || spec === 'groq-sdk'

describe('engine imports', () => {
  it('app code imports only the browser-safe engine files', () => {
    const violations = appFiles(webSrc).flatMap((file) =>
      specifiers(file)
        .filter((spec) => {
          if (isServerOnly(spec)) return true
          if (!spec.startsWith('@engine/')) return false
          return !ALLOWED_ENGINE_FILES.includes(spec.slice('@engine/'.length).replace(/\.js$/, ''))
        })
        .map((spec) => `${relative(webSrc, file)} imports ${spec}`),
    )
    expect(violations).toEqual([])
  })

  it('the allowed engine files import only each other', () => {
    for (const name of ALLOWED_ENGINE_FILES) {
      for (const spec of specifiers(join(engineDir, `${name}.ts`))) {
        expect(ALLOWED_ENGINE_FILES.map((f) => `./${f}.js`), `${name}.ts imports ${spec}`).toContain(spec)
      }
    }
  })
})
