import { describe, expect, it } from 'vitest'
import { matchBuiltIn, parseMcpConfig, stripJsonComments } from './mcpConfig'

const SECRETS = ['sk-live-SECRET', 'xoxb-SECRET', 'hunter2', 'SECRET_TOKEN', 'admin@example.com', 'Bearer SECRET']

const claudeDesktop = JSON.stringify({
  mcpServers: {
    slack: {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-slack'],
      env: { SLACK_BOT_TOKEN: 'xoxb-SECRET', SLACK_TEAM_ID: 'T0' },
    },
    db: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://app:hunter2@db/prod'] },
    files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/Users/me/Desktop'] },
    crm: { command: 'crm-mcp', args: ['--api-key', 'sk-live-SECRET', '--token=SECRET_TOKEN', 'admin@example.com'] },
    docs: { type: 'http', url: 'https://mcp.example.com/v1?token=SECRET_TOKEN', headers: { Authorization: 'Bearer SECRET' } },
    both: { command: 'npx', args: ['gmail-calendar-mcp'] },
  },
})

describe('MCP config import', () => {
  it('reads Claude Desktop and .mcp.json configs, matching only clear built-in tools', () => {
    const result = parseMcpConfig(claudeDesktop)
    expect(result).toEqual({
      ok: true,
      config: {
        withSecrets: 2,
        servers: [
          { key: 'slack', hint: '@modelcontextprotocol/server-slack', match: 'slack' },
          { key: 'db', hint: '@modelcontextprotocol/server-postgres', match: 'postgres' },
          { key: 'files', hint: '@modelcontextprotocol/server-filesystem', match: 'filesystem' },
          { key: 'crm', hint: 'crm-mcp', match: null },
          { key: 'docs', hint: 'mcp.example.com', match: null },
          // Names two built-in tools, so it is not a clear match.
          { key: 'both', hint: 'gmail-calendar-mcp', match: null },
        ],
      },
    })
  })

  it('never keeps a secret: env, headers, flag values, URLs, paths or URL queries', () => {
    const output = JSON.stringify(parseMcpConfig(claudeDesktop))
    for (const secret of SECRETS) expect(output).not.toContain(secret)
    expect(output).not.toContain('/Users/me')
    expect(output).not.toContain('postgresql://')
  })

  it('reads VS Code mcp.json with comments and trailing commas, and settings.json', () => {
    const vscode = `{
      // Servers for this workspace
      "servers": {
        "github": { "type": "http", "url": "https://api.githubcopilot.com/mcp/", },
        /* a local one */
        "calendar": { "command": "uvx", "args": ["mcp-google-calendar"] },
      },
    }`
    const result = parseMcpConfig(vscode)
    expect(result.ok && result.config.servers).toEqual([
      { key: 'github', hint: 'api.githubcopilot.com', match: null },
      { key: 'calendar', hint: 'mcp-google-calendar', match: 'calendar' },
    ])
    const settings = parseMcpConfig(JSON.stringify({ 'editor.fontSize': 14, mcp: { servers: { gmail: {} } } }))
    expect(settings.ok && settings.config.servers).toEqual([{ key: 'gmail', hint: null, match: 'gmail' }])
  })

  it('explains what is wrong with a file it cannot use', () => {
    expect(parseMcpConfig('{ nope')).toMatchObject({ ok: false, error: expect.stringContaining('not valid JSON') })
    expect(parseMcpConfig('[1, 2]')).toMatchObject({ ok: false, error: expect.stringContaining('JSON object') })
    expect(parseMcpConfig('{"agents": []}')).toMatchObject({ ok: false, error: expect.stringContaining('No MCP servers') })
    expect(parseMcpConfig('{"mcpServers": {}}')).toMatchObject({ ok: false, error: 'The config lists no servers.' })
  })

  it('leaves comment-like text inside strings alone', () => {
    expect(JSON.parse(stripJsonComments('{"url": "https://x.test/a//b", "s": "/* not */", }'))).toEqual({
      url: 'https://x.test/a//b',
      s: '/* not */',
    })
  })

  it('matches whole words only', () => {
    expect(matchBuiltIn(['server-postgresql'])).toBe('postgres')
    expect(matchBuiltIn(['slackware'])).toBeNull()
    expect(matchBuiltIn(['mcp.slack.com'])).toBe('slack')
  })
})
