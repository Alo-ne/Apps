'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import '../../../ledger/ledger.css'
import '../../../passwords/passwords.css'
import { syncKeySettings } from '@/lib/keySettings'
import { getPasswordKeys } from '@/lib/passwords'
import { isCodeNeeded } from '@/lib/twoFactor'
import { tokenUser } from '@/lib/user'
import { useAutoLock } from '@/lib/useAutoLock'
import { clearUserKeys, loadUserKeys, type UserKeys } from '@/lib/userKeys'
import { AliasKeyError } from '@/lib/webmail/aliasKeys'
import { endWebmailSession } from '@/lib/webmail/api'
import { checkPublicKey, openPrivateMailbox, startPrivateSession, type PrivateMailbox, type PrivateState } from '@/lib/webmail/private'
import { Action, Notice, Panel } from '../../../ledger/_components/bits'
import { CodeScreen, UnlockScreen } from '../../../passwords/_components/Gate'
import EnvelopeStage from '../../../../webmail-site/EnvelopeStage'
import MailboxView, { WebmailLoader } from './MailboxView'

type Phase =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'locked' }
  | { kind: 'code' }
  | { kind: 'ready'; mailbox: PrivateMailbox; keys: UserKeys; end: () => void }

const SAVE_BEFORE_LOCK_MS = 5000

async function resolve(state: PrivateState, address: string, signal: AbortSignal): Promise<Phase> {
  try {
    const user = tokenUser()
    if (!user) throw new Error('Your session expired, log in again')
    const keys = await loadUserKeys(user.id).catch(() => null)
    if (!keys) {
      endWebmailSession()
      return { kind: 'locked' }
    }
    const { settings, twoFactorServices } = await getPasswordKeys()
    await syncKeySettings(keys, settings)
    if (isCodeNeeded(twoFactorServices, 'email')) return { kind: 'code' }
    await checkPublicKey(keys, address, state)
    const endSession = await startPrivateSession(keys, signal)
    const mailbox = openPrivateMailbox(keys, address)
    return { kind: 'ready', mailbox, keys, end: () => { mailbox.close(); endSession() } }
  } catch (error) {
    return { kind: 'error', message: (error as Error).message }
  }
}

export default function PrivateWebmail({ state, userEmail, sidebarWidth, isMobile, isDashboard }: {
  state: PrivateState
  userEmail: string
  sidebarWidth: number
  isMobile: boolean
  isDashboard: boolean
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [isLocking, setIsLocking] = useState(false)
  const saveOpenRef = useRef<(() => Promise<void>) | null>(null)
  const isMoving = state.state === 'moving'
  const load = useCallback(async () => setAttempt((n) => n + 1), [])

  useEffect(() => {
    if (isMoving) return
    const leaving = new AbortController()
    resolve(state, userEmail, leaving.signal).then((next) => {
      if (!leaving.signal.aborted) setPhase(next)
      else if (next.kind === 'ready') next.end()
    })
    return () => leaving.abort()
  }, [state, userEmail, isMoving, attempt])

  const ready = phase.kind === 'ready' ? phase : null
  useEffect(() => ready?.end, [ready])
  useEffect(() => {
    ready?.mailbox.publishAliasKeys().catch((error) => {
      if (error instanceof AliasKeyError) toast.error(error.message, { duration: 30000 })
      else console.error('Could not save the keys of your aliases', error)
    })
  }, [ready])

  const saveAndHide = useCallback(async () => {
    const save = saveOpenRef.current
    if (save) {
      setIsLocking(true)
      await Promise.race([save(), new Promise((_, reject) => setTimeout(reject, SAVE_BEFORE_LOCK_MS))])
        .catch(() => toast.error("The message you were writing couldn't be saved before locking", { duration: 10000 }))
    }
    setPhase({ kind: 'locked' })
    setIsLocking(false)
  }, [])
  const lock = useCallback(() => {
    clearUserKeys().catch(() => {})
    void saveAndHide()
  }, [saveAndHide])
  useAutoLock(!!ready && !isLocking, lock, saveAndHide)

  if (ready) {
    return (
      <>
        {isLocking && <Notice message="Saving your message and locking…" />}
        <div hidden={isLocking}>
          <MailboxView mailbox={ready.mailbox} keys={ready.keys} userEmail={userEmail} sidebarWidth={sidebarWidth} isMobile={isMobile} onLock={lock} saveOpenRef={saveOpenRef} />
        </div>
      </>
    )
  }

  const step = isMoving ? (
    <Notice message="Your mail is still being encrypted. Finish that and your mailbox opens here.">
      <Link href="/dashboard/email" className="lg-focus inline-block rounded text-[12.5px] font-semibold" style={{ color: 'var(--d2-primary-light)' }}>
        Continue on the Email page
      </Link>
    </Notice>
  ) : phase.kind === 'loading' ? (
    <Panel>
      <div className="p-6 space-y-3" aria-busy="true" aria-label="Loading webmail">
        <span className="block h-4 w-32 rounded" style={{ background: 'var(--d2-surface)' }} />
        <span className="block h-9 rounded-lg" style={{ background: 'var(--d2-surface)' }} />
      </div>
    </Panel>
  ) : phase.kind === 'error' ? (
    <Notice message={phase.message}>
      <Action variant="ghost" onClick={load}>Try again</Action>
    </Notice>
  ) : phase.kind === 'code' ? (
    <CodeScreen onVerified={load} />
  ) : (
    <UnlockScreen onUnlocked={load} title="Your mailbox is locked" />
  )

  if (!isDashboard) {
    if (!isMoving && phase.kind === 'loading') return <WebmailLoader left={0} />
    return <EnvelopeStage still>{step}</EnvelopeStage>
  }

  return (
    <div className="space-y-5">
      <header className="min-w-0">
        <h1 className="font-heading font-semibold leading-tight text-[clamp(1.5rem,2.4vw,1.875rem)]" style={{ letterSpacing: '-0.02em', color: 'var(--d2-text)' }}>
          Webmail
        </h1>
        <p className="text-sm mt-1.5 truncate" style={{ color: 'var(--d2-text-muted)' }}>{userEmail}</p>
      </header>
      {step}
    </div>
  )
}
