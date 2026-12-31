'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, ShieldAlert } from 'lucide-react'

function Note({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="lg-note">
      {icon && <span className="lg-note-icon">{icon}</span>}
      <span>{children}</span>
    </p>
  )
}

export type CheckState = 'running' | 'ok' | 'changed' | 'error' | 'local'

const ORIGIN = 'https://check.alo.ne'
// The embed checks this against its own list
const src = () => `${ORIGIN}/?embed=ledger&host=${encodeURIComponent(window.location.hostname)}`
const TIMEOUT_MS = 30_000

function initial(): CheckState {
  if (typeof window === 'undefined') return 'running'
  const host = window.location.hostname
  if (host === '127.0.0.1' || host === 'localhost' || host.endsWith('.localhost')) return 'local'
  return 'running'
}

export function CodeCheck({ onState, gate = true }: { onState?: (s: CheckState) => void; gate?: boolean }) {
  const [state, setState] = useState<CheckState>(initial)
  const [run, setRun] = useState(0)
  const [height, setHeight] = useState(72)
  const [counts, setCounts] = useState<{ checked: number; total: number } | null>(null)
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => { onState?.(state) }, [state, onState])

  useEffect(() => {
    if (state === 'local' || state === 'ok' || state === 'changed') return
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== frame.current?.contentWindow) return
      const d = e.data
      if (!d || d.type !== 'alone-check') return
      if (typeof d.height === 'number' && d.height > 0) setHeight(Math.min(Math.ceil(d.height), 640))
      if (typeof d.checked === 'number' && typeof d.total === 'number') setCounts({ checked: d.checked, total: d.total })
      if (d.state === 'ok' || d.state === 'changed' || d.state === 'error') setState(d.state)
    }
    window.addEventListener('message', onMessage)
    const timer = window.setTimeout(() => setState((s) => (s === 'running' ? 'error' : s)), TIMEOUT_MS)
    return () => {
      window.removeEventListener('message', onMessage)
      window.clearTimeout(timer)
    }
  }, [state, run])

  const retry = () => {
    setCounts(null)
    setRun((r) => r + 1)
    setState('running')
  }

  if (state === 'local') return null

  return (
    <div className="space-y-2" aria-live="polite">
      <iframe
        key={run}
        ref={frame}
        src={src()}
        title="Signed code check"
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        className="w-full block rounded-xl"
        style={{ height, border: 0, background: 'transparent', colorScheme: 'normal' }}
      />
      {state === 'running' && (
        <Note icon={<Loader2 size={14} className="animate-spin" aria-hidden />}>
          Checking this site&apos;s code against our signed release{gate && ' before anything is unlocked'}
        </Note>
      )}
      {state === 'ok' && gate && (
        <Note>
          Signed code check passed{counts ? `, ${counts.total} files match the signed release` : ''}
        </Note>
      )}
      {state === 'error' && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-[12px]" style={{ color: 'var(--d2-text-muted)' }}>
            The signed code check couldn&apos;t run.{gate && ' You can still continue.'}
          </p>
          <button type="button" onClick={retry} className="lg-focus text-[12px] font-semibold rounded" style={{ color: 'var(--d2-primary-light)' }}>
            Retry
          </button>
        </div>
      )}
      {state === 'changed' && (
        <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl" role="alert" style={{ background: 'rgba(193, 74, 90, 0.08)', border: '1px solid rgba(193, 74, 90, 0.28)' }}>
          <ShieldAlert size={15} className="mt-0.5 flex-shrink-0" style={{ color: '#e57c8e' }} aria-hidden />
          <div className="min-w-0 space-y-1">
            <p className="text-[12.5px] font-semibold" style={{ color: 'var(--d2-text)' }}>
              Some files don&apos;t match the signed release
            </p>
            <p className="text-[12px] leading-relaxed" style={{ color: 'var(--d2-text-secondary)' }}>
              Hashes can lag a release by a minute. Try again shortly, and if it keeps happening, don&apos;t enter your
              password and tell us at support@alo.ne.
            </p>
            <button type="button" onClick={retry} className="lg-focus text-[12px] font-semibold rounded" style={{ color: 'var(--d2-primary-light)' }}>
              Check again
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
