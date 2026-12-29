import { System } from '@wailsio/runtime'
import { useEffect } from 'react'
import WebmailSite from '@/app/webmail-site/page'
import { useUser } from '@/context/UserContext'
import { getFolderCounts, hasWebmailSession } from '@/lib/webmail/api'
import { askToNotify, notify } from '../lib/device'

const CHECK_MS = 60_000

function useNewMail(username: string | null) {
  useEffect(() => {
    if (System.IsMobile()) return
    askToNotify().catch(console.error)
    let lastTotal = Infinity
    const check = async () => {
      if (!hasWebmailSession()) return
      const { total, unread } = (await getFolderCounts()).find(({ folder }) => folder === 'inbox') ?? { total: 0, unread: 0 }
      const isNew = total > lastTotal && unread > 0
      lastTotal = total
      if (isNew && !document.hasFocus()) await notify('New mail', `${unread} unread in your inbox`)
    }
    const timer = setInterval(() => check().catch(console.error), CHECK_MS)
    return () => clearInterval(timer)
  }, [username])
}

export default function Mail() {
  useNewMail(useUser().state.username)
  return <WebmailSite />
}
