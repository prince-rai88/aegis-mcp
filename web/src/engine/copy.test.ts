import { describe, expect, it } from 'vitest'
import { formatScore, highestSeverity, joinNames, ruleTitle } from './copy'

describe('display copy', () => {
  it('formats engine scores', () => {
    expect(formatScore(0)).toBe('0.0')
    expect(formatScore(0.6)).toBe('0.6')
    expect(formatScore(0.7)).toBe('0.7')
    expect(formatScore(1)).toBe('1.0')
    expect(formatScore(0.45)).toBe('0.45')
  })

  it('joins names', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Gmail'])).toBe('Gmail')
    expect(joinNames(['Gmail', 'Dropbox'])).toBe('Gmail and Dropbox')
    expect(joinNames(['Gmail', 'Dropbox', 'Slack'])).toBe('Gmail, Dropbox and Slack')
  })

  it('picks the highest severity', () => {
    expect(highestSeverity([])).toBeNull()
    expect(highestSeverity(['high', 'critical', 'medium'])).toBe('critical')
  })

  it('falls back to the rule ID for rules without copy', () => {
    expect(ruleTitle('exfiltration')).toBe('Data exfiltration')
    expect(ruleTitle('future-rule')).toBe('future-rule')
  })
})
