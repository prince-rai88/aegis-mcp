import { describe, expect, it } from 'vitest'
import { evaluate, makeCatalog } from '@/engine/adapter'
import { readShareHash, shareHash } from './link'
import { buildReport } from './report'

describe('share links', () => {
  const catalog = makeCatalog([{ id: 'custom-crm', name: 'CRM', capabilities: ['SEND_EXTERNAL'], builtIn: false }])

  it('round-trips built-in tools and removed permissions, and leaves custom tools out', () => {
    const { hash, leftOut } = shareHash(['gmail', 'dropbox', 'custom-crm'], { gmail: ['SEND_EXTERNAL'] }, catalog)
    expect(hash).toBe('#share=1&tools=gmail%2Cdropbox&removed=gmail.SEND_EXTERNAL')
    expect(leftOut).toEqual(['CRM'])
    expect(readShareHash(hash)).toEqual({ tools: ['gmail', 'dropbox'], revoked: { gmail: ['SEND_EXTERNAL'] }, ignored: 0 })
  })

  it('ignores anything the engine does not know, and counts it', () => {
    const shared = readShareHash(
      '#share=1&tools=gmail,ghost,gmail,<script>&removed=gmail.LAUNCH,slack.WRITE_PUBLIC,gmail.READ_PRIVATE_DATA',
    )
    expect(shared).toEqual({ tools: ['gmail'], revoked: { gmail: ['READ_PRIVATE_DATA'] }, ignored: 5 })
  })

  it('is not fooled by other hashes', () => {
    expect(readShareHash('')).toBeNull()
    expect(readShareHash('#section-2')).toBeNull()
    expect(readShareHash('#share=9&tools=gmail')).toBeNull()
  })
})

describe('report', () => {
  it('describes the agent, its findings and the rules used, from the engine', () => {
    const evaluation = evaluate(['gmail', 'slack'], undefined, 'Support', { slack: ['WRITE_PUBLIC'] })
    const report = buildReport(evaluation, 'Support', new Date('2026-01-02T03:04:05Z'))
    expect(report).toMatchObject({
      format: 'aegis-report',
      version: 1,
      generatedAt: '2026-01-02T03:04:05.000Z',
      agent: 'Support',
      riskScore: 1,
      tools: [
        { id: 'gmail', name: 'Gmail', permissions: ['SEND_EXTERNAL', 'READ_PRIVATE_DATA'], removedPermissions: [] },
        { id: 'slack', name: 'Slack', permissions: ['SEND_EXTERNAL'], removedPermissions: ['WRITE_PUBLIC'] },
      ],
      findings: [
        {
          ruleId: 'exfiltration',
          title: 'Data exfiltration',
          severity: 'critical',
          tools: ['Gmail', 'Slack'],
          recommendedFix: { simulation: true, riskScoreAfter: 0 },
        },
      ],
    })
    expect(report.rules.map((r) => r.id)).toEqual(['exfiltration', 'public-leak', 'destructive'])
  })
})
