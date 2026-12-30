'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { animate, cubicBezier, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'framer-motion'
import MailDomainWalls from '@/components/landing/svgs/mailDomains'
import { EnvelopeBack, EnvelopeFlap, EnvelopeFront } from '@/components/landing/svgs/mailEnvelope'
import LogoLoader from '../dashboard/_components/LogoLoader'

const SECONDS = 2.2
const SKIP_SECONDS = 0.25
const ARRIVE_SECONDS = 0.5
const LEAVE_SECONDS = 0.9
const REDUCED_SECONDS = 0.2
const RESIZE_SECONDS = 0.45
const SWAP_MS = 220

const OPEN = [0.1, 0.46]
const FLAP_BEHIND = 0.31
const RISE = [0.42, 0.78]
const GROW = [0.76, 1]

const easeInOut = cubicBezier(0.65, 0, 0.35, 1)
const easeOut = cubicBezier(0.16, 1, 0.3, 1)
const part = (v: number, [from, to]: number[]) => Math.min(1, Math.max(0, (v - from) / (to - from)))

const LOWEST_CARD = 320
const CORNER = 16

let hasPlayed = false

type Card = { still?: boolean; isLoading?: boolean }
type Stage = {
  isUp: boolean
  slot: HTMLElement | null
  // 0 is the envelope and 1 is the mailbox
  gone: MotionValue<number>
  cardBoxRef: RefObject<DOMRect | null>
  add: (card: Card) => () => void
}

const StageContext = createContext<Stage | null>(null)

export const useIsStageUp = () => useContext(StageContext)?.isUp ?? false

type Moves = { y: MotionValue<number>; rotateX: MotionValue<number>; rotateY: MotionValue<number> }

function Layer({ zIndex, moves, boxRef, children }: { zIndex: number | MotionValue<number>; moves: Moves; boxRef?: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  return (
    <motion.div aria-hidden className="absolute inset-0 flex items-center justify-center perspective-[1100px] pointer-events-none" style={{ zIndex }}>
      <motion.div ref={boxRef} className="relative shrink-0 w-[min(92vw,80svh,760px)] aspect-[640/420] transform-3d" style={moves}>
        {children}
      </motion.div>
    </motion.div>
  )
}

function Envelope({ stage, still, isLoading, setSlot, onGone }: { stage: Stage; still?: boolean; isLoading: boolean; setSlot: (slot: HTMLElement | null) => void; onGone: () => void }) {
  const { isUp, slot, gone, cardBoxRef } = stage
  const reduced = useReducedMotion()
  const [isStill] = useState(() => still || hasPlayed || !!reduced)
  const clock = useMotionValue(isStill ? 1 : 0)
  const cardRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const size = useMotionValue({ card: 0, fit: 1, envelope: 0 })
  const height = useMotionValue(0)

  useLayoutEffect(() => {
    if (!isUp) cardBoxRef.current = cardRef.current!.getBoundingClientRect()
    else if (!isStill && !hasPlayed) return gone.set(0)
    const moving = animate(gone, isUp ? 0 : 1, {
      duration: reduced ? REDUCED_SECONDS : isUp ? ARRIVE_SECONDS : LEAVE_SECONDS,
      ease: 'linear',
      onComplete: isUp ? undefined : onGone,
    })
    return () => moving.stop()
  }, [isUp, isStill, reduced, gone, cardBoxRef, onGone])

  useLayoutEffect(() => {
    if (!slot) return
    const card = cardRef.current!, box = boxRef.current!
    let target = 0
    const measure = () => {
      // Empty while loading so the card keeps its size
      const next = slot.offsetHeight || target
      if (!next) return
      size.set({
        card: next,
        envelope: box.offsetHeight,
        fit: Math.min(1, 0.84 * box.offsetWidth / card.offsetWidth, 0.76 * box.offsetHeight / next),
      })
      if (next === target) return
      if (reduced || !target) height.set(next)
      else animate(height, next, { duration: RESIZE_SECONDS, ease: easeInOut })
      target = next
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    observer.observe(box)
    return () => observer.disconnect()
  }, [slot, size, height, reduced])

  useEffect(() => {
    if (isStill) return
    let playing = animate(clock, 1, { duration: SECONDS, ease: 'linear', onComplete: () => { hasPlayed = true } })
    const skip = () => {
      if (clock.get() === 1) return
      playing.stop()
      playing = animate(clock, 1, { duration: SKIP_SECONDS })
      hasPlayed = true
    }
    window.addEventListener('keydown', skip, { once: true })
    window.addEventListener('pointerdown', skip, { once: true })
    return () => {
      playing.stop()
      window.removeEventListener('keydown', skip)
      window.removeEventListener('pointerdown', skip)
    }
  }, [clock, isStill])

  const open = useTransform(clock, (v) => part(v, OPEN) * 0.34)
  const rise = useTransform(clock, (v) => easeInOut(part(v, RISE)))
  const walls = useTransform(clock, (v) => easeOut(v))
  const moves: Moves = {
    y: useTransform(() => {
      const { envelope } = size.get()
      const rest = Math.max(height.get(), LOWEST_CARD) / 2 + envelope * 0.19
      return rise.get() * rest + (reduced ? 0 : easeInOut(gone.get()) * envelope)
    }),
    rotateX: useTransform(clock, (v) => 14 * (1 - easeInOut(part(v, OPEN)))),
    rotateY: useTransform(clock, (v) => -18 * (1 - easeInOut(part(v, OPEN)))),
  }
  const flapLayer = useTransform<number, number>(clock, (v) => (v < FLAP_BEHIND ? 4 : 1))

  const cardY = useTransform(() => {
    const { card, envelope, fit } = size.get()
    return (1 - rise.get()) * (fit * card / 2 - envelope * 0.32)
  })
  const cardScale = useTransform(() => {
    const { fit } = size.get()
    return fit + (1 - fit) * easeOut(part(clock.get(), GROW))
  })
  const cardLayer = useTransform(clock, (v) => (v < RISE[1] ? 2 : 5))
  const cardOpacity = useTransform(clock, (v) => (v < FLAP_BEHIND ? 0 : 1))
  const opacity = useTransform(gone, (v) => 1 - part(v, reduced ? [0, 1] : [0.45, 1]))

  return (
    <motion.div data-stage data-d2="dark" inert={!isUp} className="fixed inset-0 overflow-y-auto overflow-x-hidden bg-[#141322] text-[var(--d2-text)]" style={{ opacity }}>
      <motion.div initial={{ opacity: isStill ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="relative min-h-full grid place-items-center overflow-hidden px-4 py-16">
        <MailDomainWalls p={walls} />
        <div aria-hidden className="absolute left-1/2 top-1/2 size-[150vmax] -translate-x-1/2 -translate-y-1/2 bg-radial from-primary/15 to-transparent to-50% pointer-events-none" />
        <Layer zIndex={1} moves={moves} boxRef={boxRef}><EnvelopeBack /></Layer>
        <Layer zIndex={flapLayer} moves={moves}><EnvelopeFlap p={open} /></Layer>
        <motion.div ref={cardRef} className="relative w-full max-w-[440px] rounded-2xl overflow-hidden bg-[#141322]" style={{ height, y: cardY, scale: cardScale, opacity: cardOpacity, zIndex: cardLayer }}>
          <div className="absolute inset-0 bg-[var(--d2-card)]" />
          {/* The card draws the edge or the steps inside get cut off */}
          <div ref={setSlot} className="relative [&_.rounded-2xl.overflow-hidden]:border-transparent! [&_.rounded-2xl.overflow-hidden]:bg-transparent!" />
          {isLoading && (
            <motion.div role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25, duration: 0.3 }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[13px]" style={{ color: 'var(--d2-text-secondary)' }}>
              <LogoLoader label="Opening your mailbox" />
              Opening your mailbox…
            </motion.div>
          )}
          <div aria-hidden className="absolute inset-0 rounded-2xl pointer-events-none" style={{ border: '1px solid var(--d2-border)' }} />
        </motion.div>
        <Layer zIndex={3} moves={moves}><EnvelopeFront /></Layer>
      </motion.div>
    </motion.div>
  )
}

// one envelope from signing in to the mailbox, whoever's asking
export function EnvelopeHost({ children }: { children: ReactNode }) {
  const [cards, setCards] = useState<Card[]>([])
  const [isShown, setIsShown] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const gone = useMotionValue(1)
  const cardBoxRef = useRef<DOMRect>(null)
  const isUp = cards.length > 0
  if (isUp && !isShown) setIsShown(true)

  const add = useCallback((card: Card) => {
    setCards((all) => [...all, card])
    return () => setCards((all) => all.filter((other) => other !== card))
  }, [])
  const hide = useCallback(() => setIsShown(false), [])
  const stage = { isUp, slot, gone, cardBoxRef, add }

  return (
    <StageContext value={stage}>
      {isShown && <Envelope stage={stage} still={cards[0]?.still} isLoading={cards.some((card) => card.isLoading)} setSlot={setSlot} onGone={hide} />}
      {children}
    </StageContext>
  )
}

function useCard({ still, isLoading }: Card) {
  const { slot, add } = useContext(StageContext)!
  useLayoutEffect(() => add({ still, isLoading }), [add, still, isLoading])
  return slot
}

export default function EnvelopeStage({ still, children }: { still?: boolean; children: ReactNode }) {
  const slot = useCard({ still })
  const [isSwap] = useState(useIsStageUp())

  useLayoutEffect(() => {
    if (!slot) return
    if (isSwap) slot.animate({ opacity: [0, 1] }, { duration: SWAP_MS, delay: SWAP_MS / 2, fill: 'backwards' })
    return () => {
      const old = slot.cloneNode(true) as HTMLElement
      old.inert = true
      old.style.cssText = 'position:absolute;inset:0 0 auto'
      slot.after(old)
      old.animate({ opacity: [1, 0] }, { duration: SWAP_MS }).onfinish = () => old.remove()
    }
  }, [slot, isSwap])

  return <><div data-stage hidden />{slot && createPortal(children, slot)}</>
}

export function StageLoading() {
  useCard({ isLoading: true })
  return <div data-stage hidden />
}

export function useOpening(isReady: boolean) {
  const stage = useContext(StageContext)
  const reduced = useReducedMotion()
  const [isOpening] = useState(!!stage?.isUp)
  const there = useMotionValue(1)
  const gone = isOpening ? stage!.gone : there
  const opacity = useTransform(gone, (v) => part(v, reduced ? [0, 1] : [0, 0.15]))
  const sheet = useTransform(gone, (v) => reduced ? 0 : 1 - easeInOut(part(v, [0.35, 0.8])))
  const clipPath = useTransform(gone, (v) => {
    const card = stage?.cardBoxRef.current
    if (v === 1 || reduced || !card) return 'none'
    const left = 1 - easeInOut(part(v, [0, 0.9]))
    const sides = [card.top, window.innerWidth - card.right, window.innerHeight - card.bottom, card.left]
    return `inset(${sides.map((side) => `${Math.max(0, side) * left}px`).join(' ')} round ${CORNER * left}px)`
  })
  return isOpening ? {
    style: { opacity, clipPath, visibility: isReady ? undefined : 'hidden' as const },
    // nobody wants to see half an inbox so it starts blank
    sheet: (
      <motion.div aria-hidden data-d2="dark" className="absolute inset-0 z-[60] bg-[#141322] pointer-events-none" style={{ opacity: sheet }}>
        <div className="absolute inset-0 bg-[var(--d2-card)]" />
      </motion.div>
    ),
  } : null
}
