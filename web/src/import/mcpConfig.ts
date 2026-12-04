/**
 * Reads an MCP client config (.mcp.json, claude_desktop_config.json, VS Code
 * mcp.json or settings.json) and lists its servers, so the user can turn them
 * into an agent.
 *
 * Configs often hold secrets: API keys under `env` and `headers`, and
 * sometimes in command arguments (a database URL with a password, a token
 * flag). So this module keeps only:
 *   - the server's name (its key in the config),
 *   - package-like command arguments (e.g. @modelcontextprotocol/server-slack),
 *     which cannot contain ":", "=" or a leading "/" and so cannot carry a URL,
 *     a password, a flag value or a path,
 *   - the hostname of a remote server's URL (never its path or query).
 * `env` and `headers` are never read: only whether a server has them, to tell
 * the user they were skipped. Nothing here is stored except what the user
 * then saves as tool names.
 */
import { BUILT_IN_TOOLS } from '@/engine/adapter'

export interface ImportedServer {
  /** The server's key in the config. */
  key: string
  /** A package name or hostname that identifies the server, if one was safe to keep. */
  hint: string | null
  /** The built-in tool this server clearly is, or null if there is no single clear match. */
  match: string | null
}

export interface ParsedConfig {
  servers: ImportedServer[]
  /** How many servers had `env` or `headers` (skipped, never read). */
  withSecrets: number
}

export type ParseResult = { ok: true; config: ParsedConfig } | { ok: false; error: string }

export const MAX_CONFIG_BYTES = 1_000_000
const MAX_SERVERS = 100

/** Words that clearly name a built-in tool. Each must be a whole word in the server's name, package or host. */
const MATCH_WORDS: Record<string, string[]> = {
  ...Object.fromEntries(BUILT_IN_TOOLS.map((t) => [t.id, [t.id]])),
  postgres: ['postgres', 'postgresql'],
}

/** npm package (optionally scoped) or a Docker image like mcp/postgres. No ":", "=", spaces or leading "/". */
const PACKAGE_LIKE = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/[a-z0-9][\w.-]*)?(@(\d[\w.-]*|latest|next))?$/i
/** Flags that take no value, so the argument after them can still be a package name. Any other flag is assumed to take one. */
const NO_VALUE_FLAGS = new Set(['-y', '--yes', '-i', '-t', '-it', '--rm', '--interactive', '-q', '--quiet', '--silent', '--init'])
const COMMON_ARGS = new Set(['run', 'exec', 'dlx', 'x', 'npx', 'uvx', 'node', 'python', 'python3', 'docker', 'deno'])

/** Remove // and /* *\/ comments and trailing commas (VS Code allows them), leaving strings alone. */
export function stripJsonComments(text: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    const next = text[i + 1]
    if (inString) {
      out += c
      if (c === '\\') {
        out += next ?? ''
        i++
      } else if (c === '"') inString = false
    } else if (c === '"') {
      inString = true
      out += c
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
    } else if (c === '/' && next === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++
      i++
    } else {
      out += c
    }
  }
  // Trailing commas: a comma followed only by whitespace before } or ].
  return out.replace(/,(\s*[}\]])/g, '$1')
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The servers object, wherever this kind of config keeps it. */
function findServers(data: Record<string, unknown>): Record<string, unknown> | null {
  if (isObject(data.mcpServers)) return data.mcpServers // Claude Desktop, Claude Code .mcp.json, Cursor
  if (isObject(data.servers)) return data.servers // VS Code mcp.json
  if (isObject(data.mcp) && isObject(data.mcp.servers)) return data.mcp.servers // VS Code settings.json
  return null
}

function hostOf(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'http:' || protocol === 'https:' ? hostname : null
  } catch {
    return null
  }
}

/**
 * The command and arguments that look like package names. A value right after
 * a flag (`--api-key sk-...`, `-e TOKEN`) is skipped, whatever it looks like.
 */
function packageArgs(command: unknown, args: unknown): string[] {
  const list = [command, ...(Array.isArray(args) ? args : [])]
  const result: string[] = []
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const previous = list[i - 1]
    if (typeof a !== 'string' || a.startsWith('-')) continue
    const afterValueFlag =
      typeof previous === 'string' && previous.startsWith('-') && !previous.includes('=') && !NO_VALUE_FLAGS.has(previous)
    if (afterValueFlag) continue
    if (a.length <= 100 && PACKAGE_LIKE.test(a) && !COMMON_ARGS.has(a.toLowerCase())) result.push(a)
  }
  return result
}

/** Only a name that says it is an MCP package or server is shown to the user. */
const SHOWABLE = /(^|[^a-z0-9])(mcp|server)([^a-z0-9]|$)/i

/** The built-in tool these words clearly name, or null if none or more than one does. */
export function matchBuiltIn(texts: string[]): string | null {
  const words = new Set(texts.flatMap((t) => t.toLowerCase().split(/[^a-z0-9]+/)))
  const matches = Object.entries(MATCH_WORDS)
    .filter(([, synonyms]) => synonyms.some((w) => words.has(w)))
    .map(([id]) => id)
  return matches.length === 1 ? matches[0]! : null
}

export function parseMcpConfig(text: string): ParseResult {
  if (text.length > MAX_CONFIG_BYTES) return { ok: false, error: 'This file is larger than 1 MB, which is too big for an MCP config.' }
  let data: unknown
  try {
    data = JSON.parse(stripJsonComments(text))
  } catch {
    return { ok: false, error: 'This is not valid JSON. Paste the whole file, including the outer braces.' }
  }
  if (!isObject(data)) return { ok: false, error: 'This is not an MCP config: it should be a JSON object.' }
  const servers = findServers(data)
  if (!servers) {
    return {
      ok: false,
      error: 'No MCP servers found. Aegis looks for "mcpServers" (Claude, Cursor), "servers" (VS Code mcp.json) or "mcp.servers" (VS Code settings).',
    }
  }

  const entries = Object.entries(servers).slice(0, MAX_SERVERS)
  if (entries.length === 0) return { ok: false, error: 'The config lists no servers.' }

  let withSecrets = 0
  const result: ImportedServer[] = entries.map(([key, value]) => {
    const server = isObject(value) ? value : {}
    if ('env' in server || 'headers' in server) withSecrets++
    const packages = packageArgs(server.command, server.args)
    const host = hostOf(server.url)
    const hint = packages.find((p) => SHOWABLE.test(p)) ?? host
    return { key: key.slice(0, 80), hint, match: matchBuiltIn([key, ...packages, ...(host ? [host] : [])]) }
  })
  return { ok: true, config: { servers: result, withSecrets } }
}
