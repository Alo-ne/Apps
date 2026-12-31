import { Fingerprint } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getFingerprint } from '../lib/api'
import { getNewVersion, getVersion } from '../lib/update'
import UpdateScreen from './UpdateScreen'

const CHECK_MS = 3_600_000

export function MailTotal() {
  const [fingerprint, setFingerprint] = useState('')
  const [version, setVersion] = useState('')
  const [newVersion, setNewVersion] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const check = () => getNewVersion().then(setNewVersion).catch(console.error)
    getFingerprint().then(setFingerprint).catch(console.error)
    getVersion().then(setVersion).catch(console.error)
    check()
    const timer = setInterval(check, CHECK_MS)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="space-y-1">
      <p title="Session fingerprint" className="flex items-center gap-1 font-mono"><Fingerprint className="w-3 h-3" /> {fingerprint}</p>
      {newVersion
        ? <button onClick={() => setIsOpen(true)} className="p-2 -m-2 font-semibold text-[var(--d2-primary-light)]">Update to {newVersion}</button>
        : <p>AloneMail {version}</p>}
      {isOpen && <UpdateScreen version={version} newVersion={newVersion} onClose={() => setIsOpen(false)} />}
    </div>
  )
}
