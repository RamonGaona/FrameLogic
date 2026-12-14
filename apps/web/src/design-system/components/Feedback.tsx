import type { ReactNode } from 'react'

interface AlertProps {
  tone?: 'info' | 'success' | 'warning' | 'error'
  title: string
  children?: ReactNode
}

export function Alert({ tone = 'info', title, children }: AlertProps) {
  return (
    <div className="fl-alert" data-tone={tone} role={tone === 'error' ? 'alert' : undefined}>
      <strong>{title}</strong>
      {children && <div>{children}</div>}
    </div>
  )
}

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="fl-loading" role="status">
      <span className="fl-spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

export function EmptyState({ title, description, action }: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="fl-empty">
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  )
}
