import { useEffect, useState } from 'react'
import { getNewVersion, getVersion } from '../lib/update'
import UpdateScreen from './UpdateScreen'

const CHECK_MS = 3_600_000

export function MailTotal() {
  const [version, setVersion] = useState('')
  const [newVersion, setNewVersion] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const check = () => getNewVersion().then(setNewVersion).catch(console.error)
    getVersion().then(setVersion).catch(console.error)
    check()
    const timer = setInterval(check, CHECK_MS)
    return () => clearInterval(timer)
  }, [])

  if (!newVersion) return <span>AloneMail {version}</span>
  return (
    <>
      <button onClick={() => setIsOpen(true)} className="p-2 -m-2 font-semibold text-[var(--d2-primary-light)]">Update to {newVersion}</button>
      {isOpen && <UpdateScreen version={version} newVersion={newVersion} onClose={() => setIsOpen(false)} />}
    </>
  )
}
