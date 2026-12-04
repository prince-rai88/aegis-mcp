import type { Severity } from '@/engine/adapter'

// Severity is never colour alone (spec §9): each level also has its own
// label, icon and line style (solid, dashed, dotted).
export const severityText: Record<Severity, string> = {
  critical: 'text-critical',
  high: 'text-high',
  medium: 'text-foreground',
}

export const severityBorder: Record<Severity, string> = {
  critical: 'border-critical border-solid',
  high: 'border-high border-dashed',
  medium: 'border-border-strong border-dotted',
}
