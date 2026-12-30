// TODO remove once applestore added
'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Bell } from 'lucide-react'
import { IS_HOME_SCREEN } from '@/lib/userKeys'

// TODO remove once applestore added
export default function AlertsButton() {
  const [enablePush, setEnablePush] = useState<() => Promise<void>>()
  useEffect(() => {
    // Loaded before the tap, iOS only asks straight after one
    if (IS_HOME_SCREEN) caches.match('/push').then((saved) => { if (!saved) import('@/lib/push').then((push) => setEnablePush(() => push.enablePush)) })
  }, [])
  if (!enablePush) return null

  const enable = () => enablePush().then(() => setEnablePush(undefined), (error: Error) => toast.error(error.message))
  return (
    <button onClick={enable} className="ml-auto flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--d2-primary-light)' }}>
      <Bell size={14} />
      Turn on alerts
    </button>
  )
}
