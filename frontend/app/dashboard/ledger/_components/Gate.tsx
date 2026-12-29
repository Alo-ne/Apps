'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import type { AccountCheck, LedgerSummary } from '@/lib/ledger'
import { verifyTwoFactor } from '@/lib/user'
import { Action, Field, Heading, Muted, Panel } from './bits'
import type { CheckState } from './CodeCheck'

export function PasswordInput({ id, value, onChange, autoComplete, invalid, describedBy, autoFocus }: {
  id: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'new-password' | 'current-password'
  invalid?: boolean
  describedBy?: string
  autoFocus?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="lg-input w-full pr-10"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        className="lg-focus absolute right-1 top-1/2 -translate-y-1/2 w-8 h-7 inline-flex items-center justify-center rounded-md"
        style={{ color: 'var(--d2-text-muted)' }}
      >
        {show ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
      </button>
    </div>
  )
}

export const emptyCheck: AccountCheck = { currentPassword: '', totpCode: '' }

export function AccountCheckFields({ id, value, onChange, error }: { id: string; value: AccountCheck; onChange: (v: AccountCheck) => void; error?: string | null }) {
  return (
    <>
      <Field label="Your dashboard password" htmlFor={`${id}-pw`} hint="The one you sign in with" error={error}>
        <PasswordInput
          id={`${id}-pw`}
          value={value.currentPassword}
          onChange={(v) => onChange({ ...value, currentPassword: v })}
          autoComplete="current-password"
          describedBy={error ? `${id}-pw-error` : `${id}-pw-hint`}
          invalid={!!error}
        />
      </Field>
      <Field label="2FA code, if you use it" htmlFor={`${id}-totp`}>
        <input
          id={`${id}-totp`}
          value={value.totpCode}
          onChange={(e) => onChange({ ...value, totpCode: e.target.value.trim() })}
          autoComplete="one-time-code"
          inputMode="numeric"
          spellCheck={false}
          className="lg-input w-full tabular-nums"
        />
      </Field>
    </>
  )
}

const previewRows = [[64, 38], [48, 52], [72, 30], [40, 44], [58, 36], [52, 48]]
const previewCats = [78, 54, 92, 36, 64]

// fake month behind the lock, nothing to see here
function GatePreview() {
  return (
    <div aria-hidden className="lg-gate-preview">
      <div className="lg-gp-hero">
        <div className="space-y-3">
          <i style={{ width: 88, height: 8 }} />
          <i style={{ width: 210, height: 30 }} />
          <div className="lg-gp-meter"><span style={{ width: '62%' }} /></div>
        </div>
        <div className="lg-gp-figs">
          {[0, 1, 2, 3].map((n) => (
            <div key={n}><i style={{ width: 44, height: 6 }} /><i style={{ width: 64, height: 11 }} /></div>
          ))}
        </div>
      </div>
      <div className="lg-gp-cols">
        <div className="lg-gp-card">
          <i style={{ width: 70, height: 9 }} />
          {previewRows.map(([a, b], n) => (
            <div key={n} className="lg-gp-row">
              <b />
              <div className="flex-1 space-y-1.5"><i style={{ width: `${a}%`, height: 8 }} /><i style={{ width: `${b}%`, height: 6 }} /></div>
              <i style={{ width: 46, height: 9 }} />
            </div>
          ))}
        </div>
        <div className="lg-gp-card">
          <i style={{ width: 84, height: 9 }} />
          {previewCats.map((w, n) => (
            <div key={n} className="space-y-2 pt-1">
              <div className="flex justify-between"><i style={{ width: 90 - n * 7, height: 7 }} /><i style={{ width: 52, height: 7 }} /></div>
              <div className="lg-gp-meter"><span style={{ width: `${w}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function GateShell({ icon, title, preview = <GatePreview />, children }: { icon: ReactNode; title: string; preview?: ReactNode; children: ReactNode }) {
  return (
    <Panel className="lg-gate">
      <div className="lg-gate-grid">
        <div className="relative px-6 pt-8 pb-6 sm:px-9 sm:pt-10 sm:pb-8 space-y-5">
          <div className="flex items-center gap-3.5">
            <div className="lg-gate-icon">{icon}</div>
            <Heading className="text-[18px]">{title}</Heading>
          </div>
          {children}
        </div>
        {preview}
      </div>
    </Panel>
  )
}

export const submitLabel = (check: CheckState, base: string, anyway: string) =>
  check === 'running' ? 'Checking code…' : check === 'changed' ? anyway : base

// For ledgers whose owner requires 2FA
export function TwoFactorForm({ label, onVerified }: { label: string; onVerified: () => void | Promise<void> }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!code) return
    setBusy(true)
    setError(null)
    try {
      await verifyTwoFactor(code)
      setCode('')
      await onVerified()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form autoComplete="off" onSubmit={submit} className="space-y-4">
      <Field label="2FA code" htmlFor="lg-2fa" error={error} hint="A recovery code works too">
        <input
          id="lg-2fa"
          value={code}
          onChange={(e) => { setCode(e.target.value.trim()); setError(null) }}
          autoComplete="one-time-code"
          spellCheck={false}
          autoFocus
          aria-invalid={!!error || undefined}
          className="lg-input w-full tabular-nums"
        />
      </Field>
      <Action type="submit" busy={busy} disabled={!code} className="w-full h-10">{busy ? 'Checking…' : label}</Action>
    </form>
  )
}

export function TwoFactorStep({ summary, onVerified, footer }: { summary: LedgerSummary; onVerified: () => Promise<void>; footer?: ReactNode }) {
  return (
    <GateShell icon={<ShieldCheck size={15} aria-hidden />} title="Confirm it's you">
      <Muted className="max-w-[46ch]">
        {summary.isOwner
          ? 'You asked everyone on this ledger to use 2FA. Enter the code from your authenticator app to open it.'
          : `${summary.ownerUsername} asks everyone on this ledger to use 2FA. Enter the code from your authenticator app to open it.`}
      </Muted>
      <TwoFactorForm label="Open ledger" onVerified={onVerified} />
      {footer}
    </GateShell>
  )
}

export function TwoFactorSetupScreen({ summary, footer }: { summary: LedgerSummary; footer?: ReactNode }) {
  return (
    <GateShell icon={<ShieldCheck size={15} aria-hidden />} title="Turn on 2FA to open this ledger">
      <Muted className="max-w-[46ch]">
        {summary.isOwner
          ? "This ledger requires 2FA for everyone, you included, and it's off on your account. Turn it back on, then come back here."
          : `${summary.ownerUsername} requires 2FA for everyone on this ledger. Turn it on for your account, then come back here. Nothing in the ledger is lost.`}
      </Muted>
      <Link
        href="/dashboard/settings#tfa"
        className="lg-focus inline-flex items-center h-9 px-3.5 rounded-lg text-[12.5px] font-semibold"
        style={{ background: 'var(--d2-primary-dim)', border: '1px solid var(--d2-border-accent)', color: 'var(--d2-primary-light)' }}
      >
        Set up 2FA
      </Link>
      {footer && <div>{footer}</div>}
    </GateShell>
  )
}
