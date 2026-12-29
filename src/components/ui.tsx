import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cx } from '../lib/format'
import type { Severity } from '../types'

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#123D33" />
      <path
        d="M8.5 23.5c3.3 0 4.1-8.5 7.5-8.5s4.2 8.5 7.5 8.5 4.2-8.5 7.5-8.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31" cy="15" r="2.4" fill="#FF7A45" />
      <path d="M9 29.2h22" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

const SEVERITY_LABEL: Record<Severity, string> = {
  ok: 'Норма',
  warn: 'Внимание',
  crit: 'Критично'
}

export function StatusPill({
  status,
  label,
  dot = true,
  soft = false
}: {
  status: Severity
  label?: string
  dot?: boolean
  soft?: boolean
}) {
  return (
    <span className={cx('status-pill', `status-${status}`, soft && 'status-soft')}>
      {dot && <span className="status-dot" aria-hidden="true" />}
      {label ?? SEVERITY_LABEL[status]}
    </span>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  icon
}: {
  children: ReactNode
  tone?: 'neutral' | 'orange' | 'forest' | 'ok' | 'warn' | 'crit' | 'info'
  icon?: ReactNode
}) {
  return (
    <span className={cx('badge', `badge-${tone}`)}>
      {icon}
      {children}
    </span>
  )
}

export function Spinner({ size = 18, light = false }: { size?: number; light?: boolean }) {
  return (
    <span
      className={cx('spinner', light && 'spinner-light')}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}

export function PageHeader({
  eyebrow,
  title,
  lead,
  actions
}: {
  eyebrow?: ReactNode
  title: ReactNode
  lead?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  )
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  size = 'md',
  sheetOnMobile = true,
  className,
  bodyClassName
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  sheetOnMobile?: boolean
  className?: string
  bodyClassName?: string
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    restoreFocusRef.current = document.activeElement as HTMLElement | null
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.setTimeout(() => dialogRef.current?.focus(), 20)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      restoreFocusRef.current?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className={cx('modal-backdrop', sheetOnMobile && 'modal-backdrop-sheet')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={cx('modal-card', `modal-${size}`, sheetOnMobile && 'modal-sheet', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
      >
        {(title || subtitle) && (
          <div className="modal-head">
            <div className="modal-head-text">
              {title && (
                <h2 id={titleId} className="modal-title">
                  {title}
                </h2>
              )}
              {subtitle && <p className="modal-subtitle">{subtitle}</p>}
            </div>
            <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Закрыть">
              <X size={20} />
            </button>
          </div>
        )}
        <div className={cx('modal-body', bodyClassName)}>{children}</div>
      </div>
    </div>,
    document.body
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal open={open} onClose={busy ? () => undefined : onCancel} title={title} size="sm" sheetOnMobile={false}>
      <div className="confirm-body">{message}</div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={cx('btn', tone === 'danger' ? 'btn-danger' : 'btn-primary')}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && <Spinner size={16} light />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
