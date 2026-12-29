'use client'

import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { usePathname, useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import {
  Mail, AlertCircle, Lock, Eye, EyeOff, LogIn,
  ArrowUpRight, Server, Inbox,
} from 'lucide-react'
import Link from 'next/link'

import EnvelopeStage from '../../../webmail-site/EnvelopeStage'
import MailboxView, { WebmailLoader } from './components/MailboxView'
import PrivateWebmail from './components/PrivateWebmail'
import { Action, Notice } from '../../ledger/_components/bits'
import { CodeScreen } from '../../passwords/_components/Gate'
import { hasEmailAccount } from '@/lib/email'
import { getPasswordsStorageMode } from '@/lib/keyStorage'
import { isTwoFactorNeeded } from '@/lib/user'
import {
  hasWebmailSession, startWebmailSession, endWebmailSession,
  getFolderCounts, normalMailbox,
} from '@/lib/webmail/api'
import { getPrivateState, type PrivateState } from '@/lib/webmail/private'

export default function Dashboard2WebmailPage() {
  const router = useRouter()
  const isDashboard = usePathname().startsWith('/dashboard')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [privateState, setPrivateState] = useState<PrivateState | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState(220)
  const [isMobile, setIsMobile] = useState(false)

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isCodeNeeded, setIsCodeNeeded] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)

  const sidebarRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const update = () => {
      setIsMobile(window.innerWidth < 768)
      // Shell only shows its sidebar at 1100px+ landscape
      const shellSidebar = isDashboard && window.innerWidth >= 1100 && window.innerWidth > window.innerHeight
      const el = sidebarRef.current ?? document.querySelector('aside[class*="fixed"]') as HTMLElement | null
      if (!shellSidebar) {
        setSidebarWidth(0)
      } else if (el) {
        sidebarRef.current = el
        const w = el.getBoundingClientRect().width
        if (w > 0) setSidebarWidth(w)
      }
    }
    update()
    const ro = new ResizeObserver(update)
    if (sidebarRef.current) ro.observe(sidebarRef.current)
    window.addEventListener('resize', update)
    // the sidebar animates so just keep asking how wide it is
    const id = setInterval(update, 400)
    return () => { ro.disconnect(); window.removeEventListener('resize', update); clearInterval(id) }
  }, [isLoggedIn, isDashboard])

  useEffect(() => {
    const check = async () => {
      try {
        const data = await hasEmailAccount()
        if (data && 'email' in data && data.email) {
          const state = await getPrivateState()
          setPrivateState(state)
          setUserEmail(data.email)
          if (state.state !== 'off') return
          if (getPasswordsStorageMode() === 'memory' && !hasWebmailSession()) return endWebmailSession()
          setIsLoggedIn(await getFolderCounts().then(() => true, () => false))
        } else {
          toast.error('Please set up an email account first')
          router.push('/dashboard/email')
        }
      } catch {
        if (!isDashboard) return setFailed(true)
        toast.error('Failed to verify email account')
        router.push('/dashboard/email')
      } finally {
        setLoading(false)
      }
    }
    check()
  }, [router, isDashboard])

  const signIn = async () => {
    setLoggingIn(true)
    try {
      if (await isTwoFactorNeeded('email')) return setIsCodeNeeded(true)
      setIsCodeNeeded(false)
      await startWebmailSession(password)
      await getFolderCounts()
      setIsLoggedIn(true)
      toast.success('Signed in to webmail')
    } catch (error: any) {
      toast.error(error.message || 'Invalid email password')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim()) { toast.error('Please enter your email password'); return }
    void signIn()
  }

  const lock = () => {
    endWebmailSession()
    setPassword('')
    setIsLoggedIn(false)
  }

  const loaderLeft = isMobile ? 0 : sidebarWidth

  if (loading) return <WebmailLoader left={loaderLeft} />

  if (failed) {
    return (
      <EnvelopeStage still>
        <Notice message="Your mailbox couldn't be opened. Check your connection and try again.">
          <Action variant="ghost" onClick={() => window.location.reload()}>Try again</Action>
        </Notice>
      </EnvelopeStage>
    )
  }

  if (!userEmail) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="select-none">
        <div
          className="relative overflow-hidden rounded-2xl max-w-xl mx-auto mt-8"
          style={{ background: 'var(--d2-card)', border: '1px solid var(--d2-border)' }}
        >
          <div
            className="absolute top-0 left-0 right-0 h-[1.5px]"
            style={{ background: 'linear-gradient(90deg, rgba(251,191,36,0.6), transparent)' }}
          />
          <div className="p-10 flex flex-col items-center gap-5 text-center">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{ background: 'rgba(251,191,36,0.10)', border: '1px solid rgba(251,191,36,0.28)' }}
            >
              <AlertCircle size={22} style={{ color: '#fbbf24' }} />
            </div>
            <div>
              <h1 className="font-heading text-xl font-semibold mb-2" style={{ color: 'var(--d2-text)', letterSpacing: '-0.02em' }}>
                No email account yet
              </h1>
              <p className="text-sm" style={{ color: 'var(--d2-text-muted)' }}>
                Set up your Alo.ne mailbox first. Webmail needs a real inbox to log into.
              </p>
            </div>
            <button
              onClick={() => router.push('/dashboard/email')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white"
              style={{
                background: 'var(--d2-primary-dim)', border: '1px solid var(--d2-border-accent)', color: 'var(--d2-primary-light)',
                boxShadow: 'none',
              }}
            >
              <Mail size={14} />
              Set up email
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      </motion.div>
    )
  }

  if (privateState && privateState.state !== 'off') {
    return <PrivateWebmail state={privateState} userEmail={userEmail} sidebarWidth={sidebarWidth} isMobile={isMobile} isDashboard={isDashboard} />
  }

  if (isCodeNeeded) {
    const codeScreen = <CodeScreen onVerified={signIn} />
    return isDashboard ? codeScreen : <EnvelopeStage still>{codeScreen}</EnvelopeStage>
  }

  if (!isLoggedIn) {
    const form = (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className={`select-none ${isDashboard ? 'max-w-xl mx-auto mt-4' : ''}`}
      >
        <div
          className="relative overflow-hidden rounded-2xl"
          style={{ background: 'var(--d2-card)', border: '1px solid var(--d2-border)' }}
        >
          <div
            className="absolute top-0 left-0 right-0 h-[1.5px]"
            style={{ background: 'linear-gradient(90deg, var(--d2-primary) 0%, transparent 70%)', opacity: 0.5 }}
          />

          <div className="p-7 md:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: 'var(--d2-primary-dim)',
                  border: '1px solid var(--d2-border-accent)',
                  boxShadow: '0 0 22px var(--d2-primary-glow)',
                }}
              >
                <Lock size={18} style={{ color: 'var(--d2-primary-light)' }} />
              </div>
              <div>
                <h1
                  className="font-heading text-xl font-semibold leading-tight"
                  style={{ color: 'var(--d2-text)', letterSpacing: '-0.02em' }}
                >
                  Webmail sign-in
                </h1>
                <p className="text-sm mt-0.5" style={{ color: 'var(--d2-text-muted)' }}>
                  Enter the mailbox password you set for <span className="d2-mono font-semibold" style={{ color: 'var(--d2-primary-light)' }}>{userEmail}</span>.
                </p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4" autoComplete="on">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.16em] mb-1.5" style={{ color: 'var(--d2-text-faint)' }}>
                  Mailbox
                </label>
                <div
                  className="h-11 px-4 flex items-center rounded-xl d2-mono text-sm"
                  style={{
                    background: 'var(--d2-surface)',
                    border: '1px solid var(--d2-border-subtle)',
                    color: 'var(--d2-text-secondary)',
                  }}
                >
                  {userEmail}
                </div>
                <input
                  type="hidden"
                  value={userEmail || ''}
                  readOnly
                  autoComplete="username"
                  name="username"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.16em] mb-1.5" style={{ color: 'var(--d2-text-faint)' }}>
                  Mailbox password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoFocus
                    autoComplete="current-password"
                    className="w-full h-11 pl-4 pr-11 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--d2-input)',
                      border: '1px solid var(--d2-input-border)',
                      color: 'var(--d2-text)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5"
                    style={{ color: 'var(--d2-text-faint)' }}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <p className="text-[11px] mt-1.5" style={{ color: 'var(--d2-text-muted)' }}>
                  This is the IMAP/SMTP password, different from your Alo.ne account password.
                </p>
              </div>

              <motion.button
                type="submit"
                disabled={loggingIn}
                whileTap={loggingIn ? undefined : { scale: 0.99 }}
                className="w-full h-12 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: 'var(--d2-primary-dim)', border: '1px solid var(--d2-border-accent)', color: 'var(--d2-primary-light)',
                  boxShadow: 'none',
                }}
              >
                {loggingIn ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <LogIn size={14} />
                    Sign in
                  </>
                )}
              </motion.button>
            </form>

            <div className="mt-5 pt-4 flex items-center justify-between text-[11px]" style={{ borderTop: '1px solid var(--d2-border-subtle)' }}>
              <Link
                href="/dashboard/email"
                className="inline-flex items-center gap-1.5 font-semibold transition-colors"
                style={{ color: 'var(--d2-primary-light)' }}
              >
                <Inbox size={11} />
                Mailbox settings
              </Link>
              <Link
                href="/dashboard/email/imap"
                className="inline-flex items-center gap-1.5 font-semibold transition-colors"
                style={{ color: 'var(--d2-primary-light)' }}
              >
                <Server size={11} />
                IMAP setup
              </Link>
            </div>
          </div>
        </div>
      </motion.div>
    )
    return isDashboard ? form : <EnvelopeStage>{form}</EnvelopeStage>
  }

  return <MailboxView mailbox={normalMailbox} userEmail={userEmail} sidebarWidth={sidebarWidth} isMobile={isMobile} onLock={isDashboard ? undefined : lock} />
}
