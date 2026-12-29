import { useEffect } from 'react'
import { areUserKeysIdle, isLockedElsewhere, touchUserKeys } from './userKeys'

const IDLE_CHECK_MS = 10_000
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

export function useAutoLock(unlocked: boolean, onIdle: () => void, onLockedElsewhere: () => void) {
  useEffect(() => {
    if (!unlocked) return
    // Checks first or waking a laptop counts as still being here
    const check = () => { if (areUserKeysIdle()) onIdle() }
    const onActivity = () => areUserKeysIdle() ? onIdle() : touchUserKeys()
    const onStorage = (event: StorageEvent) => { if (isLockedElsewhere(event)) onLockedElsewhere() }
    onActivity()
    const timer = setInterval(check, IDLE_CHECK_MS)
    ACTIVITY.forEach((name) => window.addEventListener(name, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', check)
    window.addEventListener('storage', onStorage)
    return () => {
      clearInterval(timer)
      ACTIVITY.forEach((name) => window.removeEventListener(name, onActivity))
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('storage', onStorage)
    }
  }, [unlocked, onIdle, onLockedElsewhere])
}
