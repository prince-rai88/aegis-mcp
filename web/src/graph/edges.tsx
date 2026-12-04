import { memo } from 'react'
import { BaseEdge, getBezierPath, type EdgeProps } from '@xyflow/react'
import { cn } from '@/lib/utils'
import type { AegisEdge } from './flow'

/**
 * An edge the engine flags as part of an attack path. Moving dashes; critical
 * and high also differ in stroke width and dash pattern, not just colour.
 */
export const DangerEdge = memo(function DangerEdge(props: EdgeProps<AegisEdge>) {
  const [path] = getBezierPath(props)
  const severity = props.data?.severity ?? 'critical'
  return (
    <BaseEdge
      id={props.id}
      path={path}
      className={cn('aegis-danger-path', `aegis-danger-path--${severity}`, `aegis-emphasis--${props.data?.emphasis}`)}
    />
  )
})

export const PlainEdge = memo(function PlainEdge(props: EdgeProps<AegisEdge>) {
  const [path] = getBezierPath(props)
  return <BaseEdge id={props.id} path={path} className={cn('aegis-plain-path', `aegis-emphasis--${props.data?.emphasis}`)} />
})

