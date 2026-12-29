'use client'

import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Panel({ children, className, style, line = true }: { children: ReactNode; className?: string; style?: CSSProperties; line?: boolean }) {
  return (
    <div
      className={cn('relative rounded-2xl overflow-hidden', className)}
      style={{ background: 'var(--d2-card)', border: '1px solid var(--d2-border)', ...style }}
    >
      {line && (
        <div aria-hidden className="absolute top-0 left-0 right-0 h-[1.5px]" style={{ background: 'linear-gradient(90deg, #7c6bff60, #7c6bff00)' }} />
      )}
      {children}
    </div>
  )
}

export function Notice({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <Panel>
      <div className="p-6 space-y-3">
        <p role="alert" className="text-[13px]" style={{ color: 'var(--d2-text)' }}>{message}</p>
        {children}
      </div>
    </Panel>
  )
}

export function Heading({ children, as: Tag = 'h2', className }: { children: ReactNode; as?: 'h2' | 'h3'; className?: string }) {
  return (
    <Tag className={cn('font-heading text-sm font-semibold', className)} style={{ color: 'var(--d2-text)', letterSpacing: '-0.01em' }}>
      {children}
    </Tag>
  )
}

export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[12px] leading-relaxed', className)} style={{ color: 'var(--d2-text-muted)' }}>{children}</p>
}

export function Field({ label, htmlFor, hint, error, children, className }: {
  label: string
  htmlFor: string
  hint?: ReactNode
  error?: string | null
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-1.5 min-w-0', className)}>
      <label htmlFor={htmlFor} className="text-[11.5px] font-medium" style={{ color: 'var(--d2-text-secondary)' }}>{label}</label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-[11.5px]" style={{ color: '#e57c8e' }}>{error}</p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-[11.5px]" style={{ color: 'var(--d2-text-muted)' }}>{hint}</p>
      ) : null}
    </div>
  )
}

export function Action({
  children, onClick, variant = 'primary', disabled, busy, type = 'button', className, ariaLabel, title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'quiet' | 'ghost' | 'danger'
  disabled?: boolean
  busy?: boolean
  type?: 'button' | 'submit'
  className?: string
  ariaLabel?: string
  title?: string
}) {
  const style: CSSProperties =
    variant === 'primary'
      ? { background: 'var(--d2-primary)', color: '#fff', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), inset 0 -1px 0 rgba(0,0,0,0.18)' }
      : variant === 'quiet'
        ? { background: 'var(--d2-primary-dim)', border: '1px solid var(--d2-border-accent)', color: 'var(--d2-primary-light)' }
        : variant === 'danger'
          ? { background: 'rgba(193, 74, 90, 0.10)', border: '1px solid rgba(193, 74, 90, 0.32)', color: '#e57c8e' }
          : { background: 'var(--d2-surface-hover)', border: '1px solid var(--d2-border-subtle)', color: 'var(--d2-text-secondary)' }
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={ariaLabel}
      title={title}
      whileTap={disabled || busy ? undefined : { scale: 0.98 }}
      className={cn(
        'lg-focus inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg text-[12.5px] font-semibold whitespace-nowrap transition-[filter,opacity] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100',
        className,
      )}
      style={style}
    >
      {busy && <Loader2 size={13} className="animate-spin" aria-hidden />}
      {children}
    </motion.button>
  )
}

export function IconButton({ label, onClick, children, className, disabled }: {
  label: string
  onClick: () => void
  children: ReactNode
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={cn(
        'lg-focus inline-flex items-center justify-center w-8 h-8 rounded-md flex-shrink-0 transition-colors hover:bg-[var(--d2-surface-hover)] hover:text-[var(--d2-text)] disabled:opacity-40',
        className,
      )}
      style={{ color: 'var(--d2-text-muted)' }}
    >
      {children}
    </button>
  )
}

export function MoneyInput({ id, symbol, value, onChange, inputRef, invalid, describedBy, ariaLabel, autoFocus, placeholder = '0.00' }: {
  id?: string
  symbol: string
  value: string
  onChange: (v: string) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
  invalid?: boolean
  describedBy?: string
  ariaLabel?: string
  autoFocus?: boolean
  placeholder?: string
}) {
  return (
    <div className="relative min-w-0">
      <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] pointer-events-none" style={{ color: 'var(--d2-text-muted)' }}>{symbol}</span>
      <input
        id={id}
        ref={inputRef}
        className="lg-input w-full tabular-nums"
        style={{ paddingLeft: `calc(1.15rem + ${symbol.length * 0.5}em)` }}
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        // or someone types "rent" as an amount
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
      />
    </div>
  )
}

export function TypedConfirm({ word, value, onChange }: { word: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={`Type ${word} to confirm`} htmlFor="lg-typed-confirm">
      <input id="lg-typed-confirm" className="lg-input w-full" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} autoFocus />
    </Field>
  )
}

// A transformed parent would trap the print sheet
export function PrintSheet({ children }: { children: ReactNode }) {
  return createPortal(<div className="lg-print">{children}</div>, document.body)
}

export function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="lg-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
      <span style={{ width: `${pct}%` }} data-over={value > max} />
    </div>
  )
}
