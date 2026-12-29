'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Lock, ShieldCheck } from 'lucide-react'
import { unlockPasswords } from '@/lib/user'
import { Action, Field, Muted } from '../../ledger/_components/bits'
import { CodeCheck, type CheckState } from '../../ledger/_components/CodeCheck'
import { GateShell, PasswordInput, submitLabel, TwoFactorForm } from '../../ledger/_components/Gate'

const BARS = [22, 30, 38, 46, 52, 58, 63, 70, 74, 78, 83, 86, 90, 92, 95, 97, 98, 100]
const ROWS = [[46, 30], [62, 38], [38, 44], [54, 26], [70, 34], [44, 40]]

function Preview() {
  return (
    <div aria-hidden className="lg-gate-preview">
      <div className="lg-gp-hero">
        <div className="space-y-3">
          <i style={{ width: 96, height: 8 }} />
          <i style={{ width: 150, height: 32 }} />
          <i style={{ width: 180, height: 7 }} />
        </div>
        <div className="pw-gp-bars">{BARS.map((height, n) => <i key={n} style={{ height: `${height}%` }} />)}</div>
      </div>
      <div className="pw-gp">
        <div className="lg-gp-card">
          <i style={{ width: 70, height: 9 }} />
          {ROWS.map(([a, b], n) => (
            <div key={n} className="lg-gp-row">
              <b />
              <div className="flex-1 space-y-1.5"><i style={{ width: `${a}%`, height: 8 }} /><i style={{ width: `${b}%`, height: 6 }} /></div>
            </div>
          ))}
        </div>
        <div className="lg-gp-card">
          <div className="lg-gp-row"><b /><i style={{ width: 96, height: 11 }} /></div>
          <i style={{ width: '88%', height: 8 }} />
          <i style={{ width: '64%', height: 8 }} />
          <div className="lg-gp-meter"><span style={{ width: '82%' }} /></div>
          <i style={{ width: '100%', height: 30, borderRadius: 8 }} />
        </div>
      </div>
    </div>
  )
}

export function UnlockScreen({ onUnlocked, title = 'Passwords is locked' }: { onUnlocked: () => Promise<void>; title?: string }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // No internet means no code check but the saved copy still has to open
  const [online] = useState(() => navigator.onLine)
  const [check, setCheck] = useState<CheckState>(online ? 'running' : 'error')

  const unlock = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) return
    setBusy(true)
    setError(null)
    try {
      await unlockPasswords(password)
      await onUnlocked()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <GateShell icon={<Lock size={15} aria-hidden />} title={title} preview={<Preview />}>
      <Muted className="max-w-[46ch]">Enter the password you sign in with. It stays in your browser, which uses it to open the key to everything in here.</Muted>
      <form autoComplete="on" onSubmit={unlock} className="space-y-4">
        <Field label="Account password" htmlFor="pw-unlock" error={error}>
          <PasswordInput id="pw-unlock" value={password} onChange={(v) => { setPassword(v); setError(null) }} autoComplete="current-password" invalid={!!error} describedBy={error ? 'pw-unlock-error' : undefined} autoFocus />
        </Field>
        {online && <CodeCheck onState={setCheck} />}
        <Action type="submit" busy={busy} disabled={!password || check === 'running'} className="w-full h-10">
          {busy ? 'Unlocking…' : submitLabel(check, 'Unlock', 'Unlock anyway')}
        </Action>
      </form>
      <Muted>
        Choose if it stays unlocked after a refresh in <Link href="/dashboard/settings#encryption" className="lg-focus rounded underline underline-offset-2">Encryption settings</Link>.
      </Muted>
    </GateShell>
  )
}

export function CodeScreen({ onVerified }: { onVerified: () => Promise<void> }) {
  return (
    <GateShell icon={<ShieldCheck size={15} aria-hidden />} title="Confirm it's you" preview={<Preview />}>
      <Muted className="max-w-[46ch]">
        You asked for a 2FA code here. Enter the one from your authenticator app. It also counts for your other services until you lock them.
      </Muted>
      <TwoFactorForm label="Continue" onVerified={onVerified} />
    </GateShell>
  )
}
