'use client'

import {
  useState, useEffect, useRef, useCallback, useLayoutEffect,
} from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, Check, Lock } from 'lucide-react'

export type DropdownOption<T extends string | number> = {
  label: string
  value: T
  description?: string
  disabled?: boolean
  style?: React.CSSProperties
  fontFamily?: string
  premium?: boolean
  lock?: { href: string; label: string }
}

const PREMIUM_STYLE = { background: 'rgba(251,191,36,0.10)', border: '1px solid rgba(251,191,36,0.22)', color: '#f5c451' }
const isPremiumOpt = (o: { premium?: boolean; description?: string }) => !!o.premium || o.description === 'Premium'
const optStyle = (o: { style?: React.CSSProperties; fontFamily?: string }): React.CSSProperties | undefined =>
  o.style || o.fontFamily ? { ...(o.fontFamily ? { fontFamily: o.fontFamily } : {}), ...(o.style || {}) } : undefined

function PremiumPill() {
  return (
    <span
      className="inline-flex items-center shrink-0 h-[18px] px-1.5 rounded-md text-[10px] font-semibold leading-none"
      style={PREMIUM_STYLE}
    >
      Premium
    </span>
  )
}

export function Dropdown<T extends string | number>({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  className = '',
  mono = true,
}: {
  options: DropdownOption<T>[]
  value: T
  onChange: (v: T) => void
  placeholder?: string
  className?: string
  mono?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [focusedIdx, setFocusedIdx] = useState(-1)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; flip: boolean } | null>(null)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // Portals can't render on the server
  useEffect(() => { setMounted(true) }, [])

  const selected = options.find((o) => o.value === value)
  const selectedStyle = selected ? optStyle(selected) : undefined

  const computePos = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const margin = 6
    const pad = 12
    const maxH = Math.min(options.length * 40 + 8, 320)

    const spaceBelow = window.innerHeight - rect.bottom - pad
    const flip = spaceBelow < maxH + margin && rect.top > maxH + margin
    const top = flip ? rect.top - maxH - margin : rect.bottom + margin

    let left = rect.left
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad)
    }
    if (left < pad) left = pad

    setPos({ top, left, width: rect.width, flip })
  }, [options.length])

  useLayoutEffect(() => {
    if (open) computePos()
  }, [open, computePos])

  useEffect(() => {
    if (!open) return
    window.addEventListener('scroll', computePos, true)
    window.addEventListener('resize', computePos)
    return () => {
      window.removeEventListener('scroll', computePos, true)
      window.removeEventListener('resize', computePos)
    }
  }, [open, computePos])

  useEffect(() => {
    if (!open) return
    const i = options.findIndex((o) => o.value === value)
    setFocusedIdx(i >= 0 ? i : 0)
  }, [open, options, value])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t)) return
      if (triggerRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); return }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusedIdx((i) => {
          let n = i + 1
          while (n < options.length && options[n].disabled) n++
          return n < options.length ? n : i
        })
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusedIdx((i) => {
          let n = i - 1
          while (n >= 0 && options[n].disabled) n--
          return n >= 0 ? n : i
        })
      }
      if (e.key === 'Enter' || e.key === ' ') {
        if (focusedIdx >= 0 && focusedIdx < options.length && !options[focusedIdx].disabled) {
          e.preventDefault()
          onChange(options[focusedIdx].value)
          setOpen(false)
          triggerRef.current?.focus()
        }
      }
      if (e.key === 'Home') { e.preventDefault(); setFocusedIdx(0) }
      if (e.key === 'End')  { e.preventDefault(); setFocusedIdx(options.length - 1) }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, options, focusedIdx, onChange])

  useEffect(() => {
    if (!open || focusedIdx < 0 || !listRef.current) return
    const el = listRef.current.children[focusedIdx] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [open, focusedIdx])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`relative w-full flex items-center gap-2 h-10 rounded-xl px-3 transition-colors hover:border-[var(--d2-border-accent)] ${className}`}
        style={{
          background: 'var(--d2-input)',
          border: `1px solid ${open ? 'var(--d2-border-accent)' : 'var(--d2-input-border)'}`,
        }}
      >
        <span
          className={`flex-1 text-left truncate text-sm font-semibold ${mono && !selectedStyle ? 'd2-mono' : ''}`}
          style={{
            color: selected ? 'var(--d2-text)' : 'var(--d2-text-faint)',
            letterSpacing: mono && !selectedStyle ? '-0.01em' : 0,
            ...(selectedStyle || {}),
          }}
        >
          {selected?.label ?? placeholder}
        </span>
        {selected && isPremiumOpt(selected) && <PremiumPill />}
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex flex-shrink-0"
          style={{ color: open ? 'var(--d2-primary-light)' : 'var(--d2-text-faint)' }}
        >
          <ChevronDown size={13} />
        </motion.span>
      </button>

      {mounted && createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={panelRef}
              role="listbox"
              // moving it while it opens made people click the wrong thing
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="fixed rounded-xl overflow-hidden"
              style={{
                top: pos.top,
                left: pos.left,
                width: pos.width,
                maxHeight: 320,
                background: 'var(--d2-modal)',
                border: '1px solid var(--d2-border)',
                boxShadow: 'var(--d2-elevated-shadow)',
                zIndex: 260,
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div
                className="absolute top-0 left-0 right-0 h-[1.5px] pointer-events-none"
                style={{ background: 'linear-gradient(90deg, #7c6bff60, #7c6bff00)' }}
              />

              <div
                ref={listRef}
                className="d2-scroll overflow-y-auto p-1.5"
                style={{ maxHeight: 320 }}
              >
                {options.map((o, i) => {
                  const isSelected = o.value === value
                  const isFocused = i === focusedIdx
                  const isDisabled = !!o.disabled

                  if (o.lock) {
                    return (
                      <a
                        key={String(o.value)}
                        role="option"
                        aria-selected={false}
                        aria-disabled
                        href={o.lock.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative w-full flex items-center gap-2 h-9 rounded-lg pl-3 pr-2.5 transition-colors text-left hover:bg-[var(--d2-surface-hover)]"
                      >
                        <Lock size={11} className="flex-shrink-0" style={{ color: 'var(--d2-text-faint)' }} />
                        <span className="flex-1 truncate text-[12px] font-semibold" style={{ color: 'var(--d2-text-faint)' }}>
                          {o.label}
                        </span>
                        <span className="d2-mono text-[10px] truncate flex-shrink-0" style={{ color: 'var(--d2-primary-light)' }}>
                          {o.lock.label}
                        </span>
                      </a>
                    )
                  }

                  return (
                    <button
                      key={String(o.value)}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isDisabled}
                      onClick={() => {
                        if (isDisabled) return
                        onChange(o.value)
                        setOpen(false)
                        triggerRef.current?.focus()
                      }}
                      onPointerEnter={() => !isDisabled && setFocusedIdx(i)}
                      className="relative w-full flex items-center gap-2 h-9 rounded-lg pl-3 pr-2.5 transition-colors text-left"
                      style={{
                        background: isSelected
                          ? 'var(--d2-primary-dim)'
                          : isFocused
                            ? 'var(--d2-surface-hover)'
                            : 'transparent',
                        opacity: isDisabled ? 0.4 : 1,
                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="dropdown-active-bar"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute left-1 top-2 bottom-2 w-[2px] rounded-full"
                          style={{ background: 'var(--d2-primary-light)' }}
                        />
                      )}

                      <span
                        className="flex-1 truncate text-[12px] font-semibold"
                        style={{
                          color: isSelected
                            ? 'var(--d2-text)'
                            : isFocused
                              ? 'var(--d2-text)'
                              : 'var(--d2-text-secondary)',
                          paddingLeft: isSelected ? 6 : 0,
                          transition: 'padding-left 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                          ...(optStyle(o) || {}),
                        }}
                      >
                        {o.label}
                      </span>

                      {isPremiumOpt(o) && <PremiumPill />}
                      {o.description && o.description !== 'Premium' && (
                        <span
                          className="d2-mono text-[10px] truncate flex-shrink-0"
                          style={{ color: 'var(--d2-text-faint)' }}
                        >
                          {o.description}
                        </span>
                      )}

                      {isSelected && (
                        <motion.span
                          initial={{ scale: 0, rotate: -90 }}
                          animate={{ scale: 1, rotate: 0 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                          className="flex-shrink-0"
                        >
                          <Check size={11} style={{ color: 'var(--d2-primary-light)' }} />
                        </motion.span>
                      )}
                    </button>
                  )
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
