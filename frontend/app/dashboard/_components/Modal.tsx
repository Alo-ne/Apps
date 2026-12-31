'use client'

import { useEffect, useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  icon?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  variant?: 'default' | 'danger' | 'success'
  // false and you're not leaving until it's finished
  dismissable?: boolean
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  xs: 'sm:max-w-[320px]',
  sm: 'sm:max-w-[400px]',
  md: 'sm:max-w-[480px]',
  lg: 'sm:max-w-[640px]',
  xl: 'sm:max-w-[860px]',
  '2xl': 'sm:max-w-[1120px]',
}

const SPRING = { type: 'spring' as const, damping: 30, stiffness: 360 }

const PANEL_VARIANTS = {
  initial: { scale: 0.96, opacity: 0, y: 10 },
  animate: { scale: 1, opacity: 1, y: 0 },
  exit: { scale: 0.96, opacity: 0, y: 10 },
}

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--d2-card)',
  backdropFilter: 'blur(40px) saturate(140%)',
  WebkitBackdropFilter: 'blur(40px) saturate(140%)',
  border: '1px solid var(--d2-border)',
  boxShadow:
    '0 30px 70px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
}

const PANEL_SHEEN: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  background:
    'radial-gradient(80% 50% at 50% 0%, rgba(255, 255, 255, 0.05), transparent 60%)',
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  size = 'md',
  variant = 'default',
  dismissable = true,
}: ModalProps) {
  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose()
    },
    [onClose, dismissable],
  )

  useEffect(() => {
    if (open) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [open, handleEscape])

  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  // DangerActions reads this
  void variant

  const hasHeader = !!(title || subtitle || icon)
  const sizeClass = SIZE_CLASSES[size]

  if (!mounted) return null

  const tree = (
    <AnimatePresence>
      {open && (
        <Backdrop
          key="modal-backdrop"
          onClick={dismissable ? onClose : undefined}
        >
          <motion.div
            key="modal-panel"
            variants={PANEL_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={SPRING}
            className={cn(
              'relative w-full rounded-[18px] overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)]',
              sizeClass,
            )}
            style={PANEL_STYLE}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={PANEL_SHEEN} aria-hidden />
            <ModalInner
              title={title}
              subtitle={subtitle}
              icon={icon}
              footer={footer}
              hasHeader={hasHeader}
              onClose={onClose}
              dismissable={dismissable}
            >
              {children}
            </ModalInner>
          </motion.div>
        </Backdrop>
      )}
    </AnimatePresence>
  )

  return createPortal(tree, document.body)
}

// Or the first click after closing gets swallowed
function Backdrop({ onClick, children }: { onClick?: () => void; children: React.ReactNode }) {
  const present = useIsPresent()
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/55"
      style={{ pointerEvents: present ? undefined : 'none' }}
      onClick={onClick}
      aria-modal="true"
      role="dialog"
    >
      {/* blur inside a blur doesn't blur, thanks browsers */}
      <div className="absolute inset-0 backdrop-blur-[2px]" aria-hidden />
      {children}
    </motion.div>
  )
}

function ModalInner({
  title,
  subtitle,
  icon,
  children,
  footer,
  hasHeader,
  onClose,
  dismissable,
}: {
  title?: string
  subtitle?: string
  icon?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  hasHeader: boolean
  onClose: () => void
  dismissable: boolean
}) {
  return (
    <div className="relative flex flex-col min-h-0">
      {hasHeader && (
        <div className={cn('flex-shrink-0 flex justify-between gap-3 px-6 pt-5 pb-4', subtitle ? 'items-start' : 'items-center')}>
          <div className="flex items-baseline gap-2.5 min-w-0">
            {icon && (
              <span className="flex-shrink-0 inline-flex items-center justify-center self-center text-[var(--d2-text-secondary)]">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h2
                  className="font-heading text-[15px] font-semibold text-[var(--d2-text)] leading-tight truncate"
                  style={{ letterSpacing: '-0.02em' }}
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-[11.5px] text-[var(--d2-text-muted)] mt-1.5 line-clamp-2 leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {dismissable && (
            <button
              onClick={onClose}
              aria-label="Close modal"
              className={cn(
                'flex-shrink-0 flex items-center justify-center w-7 h-7 rounded-md',
                'text-[var(--d2-text-faint)] hover:text-[var(--d2-text)]',
                'hover:bg-[var(--d2-surface-hover)]',
                'transition-colors duration-150',
              )}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {!hasHeader && dismissable && (
        <div className="flex-shrink-0 flex justify-end px-3 pt-3">
          <button
            onClick={onClose}
            aria-label="Close modal"
            className={cn(
              'flex items-center justify-center w-7 h-7 rounded-md',
              'text-[var(--d2-text-faint)] hover:text-[var(--d2-text)]',
              'hover:bg-[var(--d2-surface-hover)]',
              'transition-colors duration-150',
            )}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-6 pb-5 d2-scroll overflow-y-auto min-h-0 flex-1 max-h-[75dvh]">
        {children}
      </div>

      {footer && (
        <div
          className="flex-shrink-0 px-6 py-3.5 flex justify-end items-center gap-1.5"
          style={{ borderTop: '1px solid var(--d2-border-subtle)' }}
        >
          {footer}
        </div>
      )}
    </div>
  )
}

type DangerActionsProps =
  | {
      onCancel: () => void
      onConfirm: () => void
      loading?: boolean
      cancelLabel?: string
      confirmLabel?: string
      disabled?: boolean
      destructive?: never
      primary?: never
    }
  | {
      destructive: { label: string; onClick: () => void; disabled?: boolean }
      primary: { label: string; onClick: () => void; disabled?: boolean }
      onCancel?: never
      onConfirm?: never
    }

export function DangerActions(props: DangerActionsProps) {
  if ('destructive' in props && props.destructive) {
    const { destructive, primary } = props
    return (
      <>
        <DestructiveButton
          label={destructive.label}
          onClick={destructive.onClick}
          disabled={destructive.disabled}
        />
        <motion.button
          type="button"
          onClick={primary.onClick}
          disabled={primary.disabled}
          whileTap={!primary.disabled ? { scale: 0.985 } : undefined}
          className="inline-flex items-center justify-center h-9 px-3.5 rounded-lg text-[12.5px] font-bold text-white transition-opacity duration-150 disabled:opacity-40"
          style={{
            background: 'var(--d2-primary)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.18), inset 0 -1px 0 rgba(0,0,0,0.18)',
          }}
        >
          {primary.label}
        </motion.button>
      </>
    )
  }

  const {
    onCancel, onConfirm, loading,
    cancelLabel = 'Cancel', confirmLabel = 'Delete', disabled,
  } = props
  return (
    <>
      <button
        type="button"
        onClick={onCancel}
        disabled={loading}
        className={cn(
          'inline-flex items-center justify-center h-9 px-3.5 rounded-lg text-[12.5px] font-medium',
          'text-[var(--d2-text-muted)] hover:text-[var(--d2-text-secondary)]',
          'transition-colors duration-150 disabled:opacity-50',
        )}
      >
        {cancelLabel}
      </button>
      <DestructiveButton
        label={loading ? 'Working…' : confirmLabel}
        onClick={onConfirm}
        disabled={loading || disabled}
      />
    </>
  )
}

function DestructiveButton({
  label, onClick, disabled,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileTap={!disabled ? { scale: 0.985 } : undefined}
      className="inline-flex items-center justify-center h-9 px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors duration-150 disabled:opacity-40"
      style={{
        background: 'rgba(193, 74, 90, 0.10)',
        border: '1px solid rgba(193, 74, 90, 0.32)',
        color: '#e57c8e',
      }}
      onMouseEnter={(e) => {
        if (disabled) return
        e.currentTarget.style.background = 'rgba(193, 74, 90, 0.16)'
        e.currentTarget.style.borderColor = 'rgba(193, 74, 90, 0.45)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'rgba(193, 74, 90, 0.10)'
        e.currentTarget.style.borderColor = 'rgba(193, 74, 90, 0.32)'
      }}
    >
      {label}
    </motion.button>
  )
}
