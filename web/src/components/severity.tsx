import { OctagonAlert, TriangleAlert, Info } from 'lucide-react'
import type { Severity } from '@/engine/adapter'
import { SEVERITY_LABEL } from '@/engine/copy'
import { cn } from '@/lib/utils'
import { severityBorder, severityText } from './severity-styles'

const severityIcon: Record<Severity, typeof Info> = {
  critical: OctagonAlert,
  high: TriangleAlert,
  medium: Info,
}

const badgeBase = 'inline-flex shrink-0 items-center gap-1 rounded-md border-2 px-1.5 py-0.5 text-xs font-semibold'

export function SeverityIcon({ severity, className }: { severity: Severity; className?: string }) {
  const Icon = severityIcon[severity]
  return <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', className)} />
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span className={cn(badgeBase, severityBorder[severity], severityText[severity])}>
      <SeverityIcon severity={severity} />
      {SEVERITY_LABEL[severity]}
    </span>
  )
}

export function ClearBadge() {
  return <span className={cn(badgeBase, 'border-dotted border-clear text-clear')}>Clear</span>
}
