'use client'

import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { isHeld, isLoaded, loadedPart, startLoad, usePageShown } from '@/lib/loadProgress'
import { raisePage } from '@/lib/raisePage'
import LogoLoader from './LogoLoader'

const LOGO_MS = 1700
const FASTEST_MS = 350
const GIVE_UP_MS = 10000
const QUIET_MS = 80
const SCRIPTS = 0.4
const SIGN_IN = 0.1
const OWN_ANIMATION = ['/dashboard', '/dashboard/biolink', '/webmail']

export default function LoadingScreen({ path, isSignedIn, left, steps = 0 }: { path: string; isSignedIn: boolean; left: number; steps?: number }) {
  const [isFirst] = useState(!isSignedIn)
  const [isGone, setIsGone] = useState(false)
  useState(() => startLoad(steps))
  const screen = useRef<HTMLDivElement>(null)
  const signedIn = useRef(isSignedIn)

  useEffect(() => { signedIn.current = isSignedIn }, [isSignedIn])

  useEffect(() => {
    const node = screen.current!
    const bar = node.querySelector<HTMLElement>('[role=progressbar]')!
    const drawing = node.querySelector('.drawn-logo')!.getAnimations({ subtree: true })
    const scripts = steps ? 0 : SCRIPTS
    const before = isFirst ? scripts + SIGN_IN : 0
    const started = performance.now()
    let last = started
    let shown = isFirst ? scripts : 0
    let drawn = Number(drawing[0]?.currentTime ?? LOGO_MS)
    let busyAt = started
    let hasLoaded = false
    let frame = 0

    const step = (now: number) => {
      const passed = Math.max(0, now - last)
      last = now
      if (!signedIn.current || !isLoaded()) busyAt = now
      hasLoaded ||= loadedPart() > 0 || !isLoaded()
      const isDone = signedIn.current && (now - busyAt > QUIET_MS || (now - started > GIVE_UP_MS && !isHeld()))
      const real = signedIn.current ? before + (0.95 - before) * loadedPart() : scripts
      shown = Math.max(shown, Math.min(isDone ? 1 : real, shown + passed / FASTEST_MS))
      bar.style.setProperty('--filled', String(Math.floor(shown * 10 + 0.001)))
      bar.setAttribute('aria-valuenow', String(Math.round(shown * 100)))

      drawn += passed
      const ahead = shown * LOGO_MS - drawn
      if (ahead > 0) {
        drawn += ahead
        drawing.forEach((part) => { part.currentTime = Number(part.currentTime) + ahead })
      }

      const isEmpty = isDone && !hasLoaded && !isFirst
      if (!isEmpty && (shown < 1 || drawn < LOGO_MS)) {
        frame = requestAnimationFrame(step)
        return
      }
      usePageShown.setState(true)
      if (!OWN_ANIMATION.includes(path)) raisePage(document.querySelector('.d2-page > div')!)
      node.style.pointerEvents = 'none'
      node.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' }).onfinish = () => setIsGone(true)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [isFirst, path, steps])

  if (isGone) return null

  return (
    <div
      ref={screen}
      className={`fixed right-0 bottom-0 flex items-center justify-center bg-[var(--d2-bg)] ${isFirst ? 'top-0 z-[70]' : 'top-14 z-20'}`}
      style={isFirst ? { left: 0 } : { left, '--filled': 0 } as CSSProperties}
    >
      <LogoLoader isReal />
    </div>
  )
}
