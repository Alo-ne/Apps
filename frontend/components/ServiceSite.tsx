'use client'

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { LogOut, Moon, Sun } from 'lucide-react'
import { useUser } from '@/context/UserContext'
import { TWO_FACTOR_NEEDED } from '@/lib/twoFactor'
import '@/app/dashboard/ledger/ledger.css'
import { CodePrompt } from '@/app/dashboard/_components/CodeModal'
import LoadingScreen from '@/app/dashboard/_components/LoadingScreen'
import { useD2Theme } from '@/app/dashboard/_components/ThemeProvider'
import { Action, Field, Heading, IconButton, Panel } from '@/app/dashboard/ledger/_components/bits'
import { PasswordInput } from '@/app/dashboard/ledger/_components/Gate'

type StageProps = { children: ReactNode }

function PlainStage({ children }: StageProps) {
  return <div className="mx-auto max-w-[420px] pt-[14vh]">{children}</div>
}

function SignIn({ name }: { name: string }) {
  const { login } = useUser()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isCodeNeeded, setIsCodeNeeded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const signIn = async (code?: string) => {
    const { error: problem } = await login(username.trim().toLowerCase(), password, code).catch(() => { throw new Error("Couldn't reach alo.ne, check your connection") })
    if (problem === TWO_FACTOR_NEEDED) setIsCodeNeeded(true)
    else if (problem) throw new Error(problem)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    await signIn().catch((err: Error) => setError(err.message))
    setBusy(false)
  }

  if (isCodeNeeded) return (
    <Panel>
      <div className="p-6"><CodePrompt label="Sign in" onSubmit={signIn} onBack={() => setIsCodeNeeded(false)} /></div>
    </Panel>
  )

  return (
    <Panel>
      <form onSubmit={submit} autoComplete="on" className="p-6 space-y-4">
        <Heading className="text-[20px]">Sign in to Alone<span className="bg-linear-to-r from-[var(--d2-text)] to-[var(--d2-primary)] bg-clip-text text-transparent">{name}</span></Heading>
        <Field label="Dashboard username" htmlFor="wm-name">
          <input id="wm-name" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus className="lg-input w-full" />
        </Field>
        <Field label="Dashboard password" htmlFor="wm-password" error={error}>
          <PasswordInput id="wm-password" value={password} onChange={setPassword} autoComplete="current-password" invalid={!!error} describedBy={error ? 'wm-password-error' : undefined} />
        </Field>
        <Action type="submit" busy={busy} disabled={!username.trim() || !password} className="w-full h-10">
          {busy ? 'Signing in…' : 'Sign in'}
        </Action>
      </form>
    </Panel>
  )
}

export default function ServiceSite({ name, stage: Stage = PlainStage, loadingSteps, children }: { name: string; stage?: (props: StageProps) => ReactNode; loadingSteps?: number; children: ReactNode }) {
  const { state, logout, refreshUser } = useUser()
  const { isDark, toggle } = useD2Theme()
  const [checked, setChecked] = useState(false)
  const [isOpening, setIsOpening] = useState(true)
  const isLoggedIn = !!state.accessToken
  if (isOpening && checked && !isLoggedIn) setIsOpening(false)

  useEffect(() => {
    refreshUser(true).finally(() => setChecked(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="group/site min-h-screen [--nav-space:0px] [--bar:0px]" style={{ background: 'var(--d2-bg)', color: 'var(--d2-text)' }}>
      {loadingSteps && isOpening && <LoadingScreen path="/webmail" isSignedIn={isLoggedIn} left={0} steps={loadingSteps} />}
      <header className="relative z-10 flex items-center justify-end h-14 group-has-[[data-mailbox]]/site:h-[var(--bar)] px-4 md:px-6 group-has-[[data-stage]]/site:[--d2-text-muted:rgba(235,232,255,0.55)] group-has-[[data-stage]]/site:[--d2-text-secondary:rgba(235,232,255,0.55)]">
        <div className="flex items-center gap-1 group-has-[[data-mailbox]]/site:hidden">
          <span className="group-has-[[data-stage]]/site:hidden">
            <IconButton label={isDark ? 'Light theme' : 'Dark theme'} onClick={toggle}>{isDark ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}</IconButton>
          </span>
          {isLoggedIn && <IconButton label="Sign out" onClick={logout}><LogOut size={14} aria-hidden /></IconButton>}
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 md:px-6 py-6">
        {isLoggedIn ? children : checked && <Stage><SignIn name={name} /></Stage>}
      </main>
    </div>
  )
}
