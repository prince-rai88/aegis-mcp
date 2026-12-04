import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { ShieldHalf, Wrench } from 'lucide-react'
import { SeverityIcon } from '@/components/severity'
import { severityBorder, severityText } from '@/components/severity-styles'
import { cn } from '@/lib/utils'
import type { AegisNode, Emphasis } from './flow'

const handleClass = '!pointer-events-none !opacity-0'

const emphasisClass: Record<Emphasis, string> = {
  normal: '',
  active: '',
  dimmed: 'opacity-25',
  removing: 'opacity-60 !border-dashed',
}

function frame(selected: boolean, emphasis: Emphasis) {
  return cn(
    'flex h-full w-full items-center gap-2 rounded-lg border bg-card px-3 text-left transition-opacity duration-200',
    selected && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
    emphasisClass[emphasis],
  )
}

function RemovedNote({ emphasis }: { emphasis: Emphasis }) {
  return emphasis === 'removing' ? <span className="text-[11px] text-muted-foreground">Removed by fix</span> : null
}

export const AgentNode = memo(function AgentNode({ data, selected }: NodeProps<AegisNode>) {
  return (
    <div className={cn(frame(selected, data.emphasis), 'border-2 border-primary')}>
      <ShieldHalf aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <div className="min-w-0">
        <div className="truncate font-display text-sm font-semibold">{data.label}</div>
        <div className="text-[11px] text-muted-foreground">
          {data.toolCount} {data.toolCount === 1 ? 'tool' : 'tools'}
        </div>
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className={handleClass} />
    </div>
  )
})

export const ToolNode = memo(function ToolNode({ data, selected }: NodeProps<AegisNode>) {
  return (
    <div className={cn(frame(selected, data.emphasis), 'border-border-strong')}>
      <Handle type="target" position={Position.Left} isConnectable={false} className={handleClass} />
      <Wrench aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className={cn('truncate text-sm font-medium', data.emphasis === 'removing' && 'line-through')}>
          {data.label}
        </div>
        <RemovedNote emphasis={data.emphasis} />
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className={handleClass} />
    </div>
  )
})

export const CapabilityNode = memo(function CapabilityNode({ data, selected }: NodeProps<AegisNode>) {
  const { severity } = data
  return (
    <div className={cn(frame(selected, data.emphasis), severity ? cn('border-2', severityBorder[severity]) : 'border-border')}>
      <Handle type="target" position={Position.Left} isConnectable={false} className={handleClass} />
      {severity && <SeverityIcon severity={severity} className={cn('size-4', severityText[severity])} />}
      <div className="min-w-0">
        <div className={cn('truncate text-sm font-medium', data.emphasis === 'removing' && 'line-through')}>
          {data.label}
        </div>
        {data.emphasis === 'removing' ? (
          <RemovedNote emphasis={data.emphasis} />
        ) : (
          <div className="truncate font-mono text-[10px] text-muted-foreground">{data.capability}</div>
        )}
      </div>
    </div>
  )
})

