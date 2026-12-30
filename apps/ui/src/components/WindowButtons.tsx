import { Events, System, Window } from '@wailsio/runtime'
import { Minus, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '@/app/dashboard/ledger/_components/bits'
import { useUser } from '@/context/UserContext'

const icon = new URL('../../../../frontend/app/webmail-site/icon.svg', import.meta.url).href

export default function WindowButtons() {
  const { state } = useUser()
  const [isOffline, setIsOffline] = useState(false)
  useEffect(() => Events.On('offline', ({ data }) => setIsOffline(data)), [])

  return (
    <>
      {isOffline && state.accessToken && <p role="status" className="fixed inset-x-0 top-0 z-20 h-[var(--bar,3.5rem)] px-4 flex items-center justify-center pointer-coarse:in-[:root:has([data-mailbox])]:justify-end pointer-coarse:in-[:root:has([data-mailbox=email])]:hidden text-[13px] pointer-events-none text-[var(--d2-text-muted)]">Offline, showing saved mail</p>}
      {!System.IsMac() && !System.IsMobile() && (
        <div className="window-buttons fixed right-3 top-0 z-[100] h-[var(--bar,3.5rem)] flex items-center gap-1 [--d2-text-muted:var(--d2-text-secondary)]">
          <p className="fixed left-4 top-0 h-[var(--bar,3.5rem)] flex items-center gap-2 font-heading text-[14px] font-semibold pointer-events-none text-[var(--d2-text)]"><img src={icon} alt="" className="size-5" />AloneMail</p>
          <IconButton label="Minimise" onClick={() => Window.Minimise()}><Minus size={14} aria-hidden /></IconButton>
          <IconButton label="Maximise" onClick={() => Window.ToggleMaximise()}><Square size={12} aria-hidden /></IconButton>
          <IconButton label="Close" onClick={() => Window.Close()}><X size={14} aria-hidden /></IconButton>
        </div>
      )}
    </>
  )
}
