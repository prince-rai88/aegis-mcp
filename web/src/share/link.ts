/**
 * Share an agent as a link: its built-in tools and the permissions removed
 * from them, in the URL hash (never sent to a server). Custom tools are left
 * out; the workspace file shares those. Everything read back from a link is
 * checked against the engine's registry, and anything unknown is ignored.
 */
import { BUILT_IN_CATALOG, toolCapabilities, type Capability, type Catalog, type Revoked } from '@/engine/adapter'

const VERSION = '1'

export interface SharedAgent {
  tools: string[]
  revoked: Revoked
  /** How many entries in the link were not recognised and were ignored. */
  ignored: number
}

/** The hash part of a share link, and the names of custom tools it had to leave out. */
export function shareHash(tools: string[], revoked: Revoked, catalog: Catalog): { hash: string; leftOut: string[] } {
  const builtIn = tools.filter((t) => Object.hasOwn(BUILT_IN_CATALOG.registry, t))
  const leftOut = tools.filter((t) => !builtIn.includes(t)).map((t) => catalog.names[t] ?? t)
  const params = new URLSearchParams({ share: VERSION, tools: builtIn.join(',') })
  const removed = builtIn.flatMap((t) => (revoked[t] ?? []).map((cap) => `${t}.${cap}`))
  if (removed.length > 0) params.set('removed', removed.join(','))
  return { hash: `#${params.toString()}`, leftOut }
}

/** Read a share link's hash. Null if the hash is not a share link. */
export function readShareHash(hash: string): SharedAgent | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (params.get('share') !== VERSION) return null
  const list = (key: string) => (params.get(key) ?? '').split(',').filter(Boolean).slice(0, 100)

  let ignored = 0
  const tools: string[] = []
  for (const t of list('tools')) {
    if (Object.hasOwn(BUILT_IN_CATALOG.registry, t) && !tools.includes(t)) tools.push(t)
    else ignored++
  }
  const revoked: Revoked = {}
  for (const entry of list('removed')) {
    const [toolId = '', cap = ''] = entry.split('.')
    if (tools.includes(toolId) && toolCapabilities(toolId).includes(cap as Capability)) {
      revoked[toolId] = [...new Set([...(revoked[toolId] ?? []), cap as Capability])]
    } else ignored++
  }
  return { tools, revoked, ignored }
}
