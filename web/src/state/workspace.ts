/**
 * The user's workspace: their agents and any custom tools. Pure data plus a
 * validator used for everything that comes from outside the app (local
 * storage, an imported file), so a bad or hostile file cannot put unknown
 * capabilities or tool IDs into the engine.
 */
import { ALL_CAPABILITIES, BUILT_IN_TOOLS, type Capability, type Revoked, type ToolDef } from '@/engine/adapter'

export interface Agent {
  id: string
  name: string
  /** Tool IDs, built-in or custom. */
  tools: string[]
  /** Permissions removed from connected tools for this agent. Omitted when none. */
  revoked?: Revoked
}

export interface Workspace {
  agents: Agent[]
  customTools: ToolDef[]
}

export const WORKSPACE_FORMAT = 'aegis-workspace'
export const WORKSPACE_VERSION = 1
export const MAX_NAME_LENGTH = 80
const MAX_ITEMS = 500

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'tool'
  )
}

export function newCustomToolId(name: string): string {
  return newId(`custom-${slug(name)}`)
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
  return name.length > 0 ? name : null
}

const isCapability = (value: unknown): value is Capability =>
  typeof value === 'string' && (ALL_CAPABILITIES as string[]).includes(value)

const builtInIds = new Set(BUILT_IN_TOOLS.map((t) => t.id))

export const DEFAULT_AGENT_ID = 'agent-sample'

export function defaultWorkspace(): Workspace {
  return { agents: [{ id: DEFAULT_AGENT_ID, name: 'Sample agent', tools: [] }], customTools: [] }
}

export interface SanitizeResult {
  workspace: Workspace
  /** What was dropped or changed, in plain words. */
  warnings: string[]
}

/** Validate untrusted workspace data. Returns null if it is not a workspace at all. */
export function sanitizeWorkspace(raw: unknown): SanitizeResult | null {
  if (typeof raw !== 'object' || raw === null) return null
  const data = raw as Record<string, unknown>
  if (!Array.isArray(data.agents) && !Array.isArray(data.customTools)) return null

  const warnings: string[] = []
  const customTools: ToolDef[] = []
  const toolIds = new Set(builtInIds)
  const granted = new Map<string, Capability[]>(BUILT_IN_TOOLS.map((t) => [t.id, t.capabilities]))

  for (const item of (Array.isArray(data.customTools) ? data.customTools : []).slice(0, MAX_ITEMS)) {
    const t = (item ?? {}) as Record<string, unknown>
    const id = typeof t.id === 'string' && /^[a-z0-9-]{1,80}$/.test(t.id) ? t.id : null
    const name = cleanName(t.name)
    if (!id || !name || toolIds.has(id)) {
      warnings.push(`Skipped a custom tool with a missing, invalid or duplicate ID or name.`)
      continue
    }
    const caps = Array.isArray(t.capabilities) ? t.capabilities : []
    const valid = [...new Set(caps.filter(isCapability))]
    if (valid.length !== caps.length) warnings.push(`Removed unknown permissions from "${name}".`)
    customTools.push({ id, name, capabilities: valid, builtIn: false })
    toolIds.add(id)
    granted.set(id, valid)
  }

  const agents: Agent[] = []
  const agentIds = new Set<string>()
  for (const item of (Array.isArray(data.agents) ? data.agents : []).slice(0, MAX_ITEMS)) {
    const a = (item ?? {}) as Record<string, unknown>
    const name = cleanName(a.name)
    let id = typeof a.id === 'string' && /^[a-z0-9-]{1,80}$/.test(a.id) ? a.id : null
    if (!name) {
      warnings.push('Skipped an agent without a name.')
      continue
    }
    if (!id || agentIds.has(id)) id = newId('agent')
    const tools = Array.isArray(a.tools) ? a.tools.filter((t): t is string => typeof t === 'string') : []
    const known = [...new Set(tools.filter((t) => toolIds.has(t)))]
    if (known.length !== tools.length) warnings.push(`Removed unknown tools from "${name}".`)
    const revoked = sanitizeRevoked(a.revoked, known, granted)
    if (revoked.dropped) warnings.push(`Removed unknown entries from the removed permissions of "${name}".`)
    agents.push(Object.keys(revoked.value).length > 0 ? { id, name, tools: known, revoked: revoked.value } : { id, name, tools: known })
    agentIds.add(id)
  }

  return { workspace: { agents, customTools }, warnings: [...new Set(warnings)] }
}

/** Keep removed permissions only for connected tools and permissions those tools grant. */
function sanitizeRevoked(raw: unknown, tools: string[], granted: Map<string, Capability[]>) {
  const value: Revoked = {}
  if (raw === undefined) return { value, dropped: false }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { value, dropped: true }
  let dropped = false
  for (const [toolId, caps] of Object.entries(raw)) {
    const list = Array.isArray(caps) ? caps : []
    const valid = tools.includes(toolId)
      ? [...new Set(list.filter((c): c is Capability => isCapability(c) && (granted.get(toolId) ?? []).includes(c)))]
      : []
    if (valid.length !== list.length || !Array.isArray(caps)) dropped = true
    if (valid.length > 0) value[toolId] = valid
  }
  return { value, dropped }
}

/** The file format for sharing a workspace. Contains names and permissions only. */
export function exportWorkspace(workspace: Workspace) {
  return {
    format: WORKSPACE_FORMAT,
    version: WORKSPACE_VERSION,
    exportedAt: new Date().toISOString(),
    agents: workspace.agents,
    customTools: workspace.customTools.map(({ id, name, capabilities }) => ({ id, name, capabilities })),
  }
}

/** Example agents, clearly labelled, so a first-time visitor sees a fleet. */
export function exampleAgents(): Agent[] {
  return [
    { id: newId('agent'), name: 'Support assistant (example)', tools: ['gmail', 'dropbox'] },
    { id: newId('agent'), name: 'Meeting notes bot (example)', tools: ['calendar', 'slack'] },
    { id: newId('agent'), name: 'Data cleanup agent (example)', tools: ['postgres', 'filesystem'] },
    { id: newId('agent'), name: 'Scheduling helper (example)', tools: ['calendar'] },
  ]
}

export type WorkspaceFileResult = { ok: true; workspace: Workspace; warnings: string[] } | { ok: false; error: string }

/** Read a workspace file someone exported. Everything in it is checked by sanitizeWorkspace. */
export function readWorkspaceFile(text: string): WorkspaceFileResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This is not valid JSON, so it is not an Aegis workspace file.' }
  }
  const record = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>
  if ('mcpServers' in record || 'servers' in record) {
    return { ok: false, error: 'This looks like an MCP config, not a workspace file. Use Import MCP config to add it as an agent.' }
  }
  if (record.format !== WORKSPACE_FORMAT) {
    return { ok: false, error: 'This is not an Aegis workspace file. Export one from the Agents page first.' }
  }
  if (typeof record.version !== 'number' || record.version > WORKSPACE_VERSION) {
    return { ok: false, error: 'This file was made by a newer version of Aegis, so it cannot be read here.' }
  }
  const result = sanitizeWorkspace(record)
  if (!result) return { ok: false, error: 'This workspace file has no agents or custom tools.' }
  return { ok: true, ...result }
}
