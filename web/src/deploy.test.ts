import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const web = join(fileURLToPath(import.meta.url), '../..')
const read = (path: string) => readFileSync(join(web, path), 'utf8')

/** The Content-Security-Policy the deployed site sends (public/vercel.json is copied into dist). */
function deployedPolicy(): string {
  const config = JSON.parse(read('public/vercel.json')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
  }
  const all = config.headers.find((h) => h.source === '/(.*)')
  const csp = all?.headers.find((h) => h.key === 'Content-Security-Policy')?.value
  if (!csp) throw new Error('public/vercel.json has no Content-Security-Policy for every path')
  return csp
}

describe('deployment headers', () => {
  it('allow the inline theme script in index.html by its hash, and no other inline script', () => {
    const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
    expect(inline).toHaveLength(1)
    const hash = `'sha256-${createHash('sha256').update(inline[0]!).digest('base64')}'`
    const scriptSrc = deployedPolicy()
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith('script-src'))
    // If this fails after editing the script in index.html, put the new hash in public/vercel.json.
    expect(scriptSrc).toBe(`script-src 'self' ${hash}`)
  })

  it('load nothing from other sites', () => {
    for (const directive of deployedPolicy().split(';')) {
      expect(directive).not.toMatch(/https?:|\*/)
    }
    expect(deployedPolicy()).toContain("frame-ancestors 'none'")
  })
})
