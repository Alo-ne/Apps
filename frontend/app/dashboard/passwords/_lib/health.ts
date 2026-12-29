import type { LoadedEntry } from './crypto'

export type Level = 'weak' | 'fair' | 'strong'
export type Health = { entry: LoadedEntry; bits: number; level: Level; reused: number }

const STRONG_BITS = 72
const WEAK_BITS = 45
export const MAX_BITS = 128

const COMMON = /password|passwort|qwerty|azerty|letmein|welcome|admin|iloveyou|dragon|monkey|football|baseball|master|login|abc123|(19|20)\d\d/gi

// aaa and 123 aren't fooling anyone
export function strengthBits(password: string): number {
  const text = password.replace(COMMON, 'a')
  if (!text) return 0
  const pool = (/[a-z]/.test(text) ? 26 : 0) + (/[A-Z]/.test(text) ? 26 : 0) + (/\d/.test(text) ? 10 : 0) + (/[^a-zA-Z\d]/.test(text) ? 30 : 0)
  let length = 1
  for (let i = 1; i < text.length; i++) {
    length += Math.abs(text.charCodeAt(i) - text.charCodeAt(i - 1)) <= 1 ? 0.2 : 1
  }
  return Math.round(Math.min(length, new Set(text).size * 2) * Math.log2(pool))
}

export const levelOf = (bits: number): Level => bits < WEAK_BITS ? 'weak' : bits < STRONG_BITS ? 'fair' : 'strong'

export const LEVEL_LABEL: Record<Level, string> = { weak: 'Weak', fair: 'Could be stronger', strong: 'Strong' }

export function checkHealth(entries: LoadedEntry[]): Map<string, Health> {
  const own = entries.filter((entry) => entry.isOwner && entry.opened?.contents.password)
  const uses = new Map<string, number>()
  for (const entry of own) {
    const { password } = entry.opened!.contents
    uses.set(password, (uses.get(password) ?? 0) + 1)
  }
  return new Map(own.map((entry) => {
    const { password } = entry.opened!.contents
    const bits = strengthBits(password)
    return [entry.id, { entry, bits, level: levelOf(bits), reused: uses.get(password)! - 1 }]
  }))
}

export const needsFix = (health?: Health) => !!health && (health.level === 'weak' || health.reused > 0)

export function healthNote({ level, reused }: Health): string {
  const also = reused > 0 ? `used for ${reused} other ${reused === 1 ? 'login' : 'logins'}` : ''
  if (level === 'weak') return also ? `Weak, and ${also}` : 'Weak, easy to guess'
  return also ? `Also ${also}` : LEVEL_LABEL[level]
}
