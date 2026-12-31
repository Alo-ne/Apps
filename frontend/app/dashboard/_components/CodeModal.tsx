'use client'

import { useState, type FormEvent } from 'react'
import { FaArrowLeft } from 'react-icons/fa'
import { ClassicButton } from '@/components/shared/classicAuth'
import { CodeInput, isCodeComplete } from '@/components/shared/codeInput'
import { Modal } from './Modal'

type CodeFormProps = {
  label: string
  // Throws what to show when the code is wrong
  onSubmit: (code: string) => Promise<void>
  onBusy?: (busy: boolean) => void
}

export function CodeForm({ label, onSubmit, onBusy }: CodeFormProps) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const working = (next: boolean) => {
    setBusy(next)
    onBusy?.(next)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !isCodeComplete(code)) return
    working(true)
    setError(null)
    try {
      await onSubmit(code)
    } catch (err) {
      setError((err as Error).message)
      setCode('')
    } finally {
      working(false)
    }
  }

  return (
    <form onSubmit={submit} autoComplete="off" className="space-y-5">
      <CodeInput value={code} onChange={(next) => { setCode(next); setError(null) }} disabled={busy} />
      {error && <p role="alert" className="px-3.5 py-3 rounded-xl bg-[#ff8fa3]/10 border border-[#ff8fa3]/25 text-sm text-[#e57c8e]">{error}</p>}
      <ClassicButton loading={busy} disabled={!isCodeComplete(code)} loadingText="Verifying">{label}</ClassicButton>
    </form>
  )
}

type CodePromptProps = CodeFormProps & { text?: string; onBack?: () => void }

// Same look as the 2FA step when logging in
export function CodePrompt({ text = 'Enter the 6-digit code from your authenticator app', onBack, onBusy, ...form }: CodePromptProps) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h2 className="font-heading font-medium text-[1.75rem] leading-[1.05] tracking-[-0.03em]" style={{ color: 'var(--d2-text)' }}>
          Two-factor <span className="bg-gradient-to-r from-primary-light to-primary bg-clip-text text-transparent">auth</span>
        </h2>
        <p className="text-sm" style={{ color: 'var(--d2-text-secondary)' }}>{text}</p>
      </div>
      <CodeForm {...form} onBusy={(next) => { setBusy(next); onBusy?.(next) }} />
      {onBack && (
        <button type="button" onClick={onBack} disabled={busy} className="group mx-auto flex items-center gap-1.5 text-sm text-[var(--d2-text-secondary)] hover:text-primary-light transition-colors cursor-pointer disabled:opacity-50">
          <FaArrowLeft className="size-3 group-hover:-translate-x-0.5 transition-transform" />
          Back
        </button>
      )}
    </div>
  )
}

export function CodeModal({ open, onClose, ...prompt }: Omit<CodePromptProps, 'onBusy' | 'onBack'> & { open: boolean; onClose?: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal open={open} onClose={() => { if (!busy) onClose?.() }} dismissable={!!onClose} size="sm">
      <div className={onClose ? 'pb-2' : 'pt-7 pb-2'}><CodePrompt {...prompt} onBusy={setBusy} /></div>
    </Modal>
  )
}
