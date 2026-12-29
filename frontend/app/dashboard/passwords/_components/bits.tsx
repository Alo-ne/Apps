'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { fingerprint } from '@/lib/crypto'
import type { PasswordUser } from '@/lib/passwords'
import { levelOf, LEVEL_LABEL, MAX_BITS, strengthBits } from '../_lib/health'

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error("Couldn't copy, your browser blocked it")
  }
}

// Loading site icons tells others what's saved here
export function Tile({ name, size }: { name?: string; size?: 'lg' }) {
  let hash = 0
  for (const char of name?.toLowerCase() ?? '') hash = (hash * 31 + char.codePointAt(0)!) % 997
  return (
    <span aria-hidden className="pw-tile" data-size={size} data-broken={!name || undefined} style={{ '--hue': 190 + (hash * 47) % 150 } as React.CSSProperties}>
      {name ? [...name.trim()][0] : '!'}
    </span>
  )
}

const MASK = '•'.repeat(12)
const NOISE = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!#%&*+-=?@'
const REVEAL_FRAMES = 14

const kindOf = (char: string) => /\d/.test(char) ? 'digit' : /[\p{L}\s]/u.test(char) ? undefined : 'symbol'

function Revealed({ value }: { value: string }) {
  const [frame, setFrame] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? REVEAL_FRAMES : 0)

  useEffect(() => {
    if (frame >= REVEAL_FRAMES) return
    const timer = setTimeout(() => setFrame(frame + 1), 28)
    return () => clearTimeout(timer)
  }, [frame])

  const characters = [...value]
  const settled = Math.floor((frame / REVEAL_FRAMES) * characters.length)
  return (
    <span className="pw-secret">
      {characters.map((char, i) => i < settled
        ? <i key={i} data-k={kindOf(char)}>{char}</i>
        : <i key={i} aria-hidden style={{ opacity: 0.35 }}>{NOISE[(i * 7 + frame * 13) % NOISE.length]}</i>)}
    </span>
  )
}

export function Secret({ value, visible, what = 'password' }: { value: string; visible: boolean; what?: string }) {
  return visible
    ? <Revealed key={value} value={value} />
    : <span className="pw-secret" data-hidden="true" role="img" aria-label={`Hidden ${what}`}>{MASK}</span>
}

export function Strength({ password, note }: { password: string; note?: string }) {
  const bits = strengthBits(password)
  const level = levelOf(bits)
  return (
    <div className="pw-strength" data-level={level}>
      <div role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={MAX_BITS} aria-valuenow={Math.min(bits, MAX_BITS)} aria-valuetext={LEVEL_LABEL[level]}>
        <span style={{ width: `${Math.min(100, (bits / MAX_BITS) * 100)}%` }} />
      </div>
      <p><span>{note ?? LEVEL_LABEL[level]}</span><span>{[...password].length} characters</span></p>
    </div>
  )
}

export function Fingerprint({ value }: { value: string }) {
  return (
    <div className="pw-print" role="img" aria-label={`Key fingerprint ${value}`}>
      {(value ? value.split(' ') : Array<string>(8).fill('····')).map((block, i) => <span key={i}>{block}</span>)}
    </div>
  )
}

export function UserFingerprint({ user }: { user: PasswordUser }) {
  const [value, setValue] = useState('')
  useEffect(() => {
    let cancelled = false
    fingerprint(user.publicKey).then((print) => { if (!cancelled) setValue(print) })
    return () => { cancelled = true }
  }, [user.publicKey])
  return <Fingerprint value={value} />
}
