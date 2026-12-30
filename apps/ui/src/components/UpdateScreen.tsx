import { Events, System } from '@wailsio/runtime'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'react-hot-toast'
import BlockBar from '@/app/dashboard/_components/BlockBar'
import { Action } from '@/app/dashboard/ledger/_components/bits'
import { getNewVersion, installUpdate } from '../lib/update'

const logo = new URL('../logo.svg', import.meta.url).href

export default function UpdateScreen({ version, newVersion, onClose }: { version: string; newVersion: string; onClose: () => void }) {
  const [isUpdating, setIsUpdating] = useState(false)
  const [downloaded, setDownloaded] = useState<number>()
  useEffect(() => Events.On('wails:updater:download-progress', ({ data }) => setDownloaded(data.total > 0 ? data.written / data.total : undefined)), [])

  const update = () => {
    setIsUpdating(true)
    getNewVersion()
      .then(installUpdate)
      .catch(() => toast.error("The update couldn't be downloaded, try again"))
      .finally(() => setIsUpdating(false))
  }

  return createPortal(
    <div role="dialog" aria-modal aria-labelledby="update-title" className="fixed inset-0 z-[90] flex flex-col items-center justify-center p-6 text-center bg-[var(--d2-bg)]">
      <img src={logo} alt="" className="size-32" />
      <h1 id="update-title" className="mt-7 font-heading text-2xl font-semibold text-[var(--d2-text)]">AloneMail {newVersion} is out</h1>
      <p className="mt-2 text-sm text-[var(--d2-text-secondary)]">You have {version}. {System.IsLinux() ? 'You can get the new one from the download page.' : 'AloneMail closes to install the new one.'}</p>
      <div className="mt-8 h-11 flex items-center gap-3">
        {isUpdating ? <BlockBar label="Updating" done={downloaded} className="w-50 h-2.5" /> : (
          <>
            <Action variant="ghost" onClick={onClose} className="h-11 px-6">Later</Action>
            <Action onClick={update} className="h-11 px-6">Update</Action>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
