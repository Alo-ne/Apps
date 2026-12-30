'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Eye, Lock } from 'lucide-react'
import { fingerprint, toBase64 } from '@/lib/crypto'
import type { Delivery } from '@/lib/webmail/types'

type Change = Extract<Delivery, { way: 'ask' }>
type Contact = { address: string; publicKey: Uint8Array<ArrayBuffer> }

const linkClass = 'font-semibold text-[var(--d2-primary-light)] hover:text-[var(--d2-text)] transition-colors'

function readableText({ because, addresses }: Extract<Delivery, { way: 'readable' }>): string {
  if (because === 'alias') return "This alias doesn't have its own key, so this passes through our server readable."
  const who = addresses.length === 1 ? `${addresses[0]} isn't a private mailbox` : `${addresses.length} of these aren't private mailboxes`
  return `${who}, so this passes through our server readable.`
}

export function KeyPrint({ address, publicKey }: Contact) {
  const [value, setValue] = useState('')
  useEffect(() => {
    let cancelled = false
    fingerprint(toBase64(publicKey)).then((print) => { if (!cancelled) setValue(print) })
    return () => { cancelled = true }
  }, [publicKey])
  return (
    <div className="min-w-0">
      <p className="truncate text-[var(--d2-text-muted)]">{address}</p>
      <p className="font-mono text-[var(--d2-text)] break-words">{value}</p>
    </div>
  )
}

export default function DeliveryLine({ delivery, error, userEmail, onAccept }: {
  delivery: Delivery | null
  error: string | null
  userEmail: string
  onAccept: (change: Change) => void
}) {
  const [showKeys, setShowKeys] = useState(false)
  if (error) return <Line icon={AlertTriangle}><p role="alert">{error}</p></Line>
  if (!delivery) return null
  if (delivery.way === 'readable') return <Line icon={Eye}><p>{readableText(delivery)}</p></Line>

  if (delivery.way === 'ask') {
    const { address, newKey } = delivery
    return (
      <Line icon={AlertTriangle}>
        <p role="alert">
          {newKey
            ? `The key of ${address} is different from last time. They may have made a new account, or someone wants to read this. Ask them another way to read you their fingerprint.`
            : `${address} had a private mailbox last time and doesn't now. If you go on, this passes through our server readable.`}
        </p>
        {newKey && <KeyPrint address={address} publicKey={newKey} />}
        <button type="button" onClick={() => onAccept(delivery)} className={linkClass}>{newKey ? "It's the same, use the new key" : 'Send it readable'}</button>
      </Line>
    )
  }

  const others = delivery.recipients.filter(({ address }) => address !== userEmail.toLowerCase())
  return (
    <Line icon={Lock}>
      <p>
        Encrypted in your browser, we can&apos;t read it.{' '}
        {others.length > 0 && (
          <button type="button" aria-expanded={showKeys} onClick={() => setShowKeys(!showKeys)} className={linkClass}>{showKeys ? 'Hide fingerprints' : 'Compare fingerprints'}</button>
        )}
      </p>
      {showKeys && (
        <>
          {others.map((contact) => <KeyPrint key={contact.envelope ?? contact.address} {...contact} />)}
          <p className="text-[var(--d2-text-muted)]">Confirm this same key is shown in their webmail.</p>
        </>
      )}
    </Line>
  )
}

function Line({ icon: Icon, children }: { icon: typeof Lock; children: React.ReactNode }) {
  return (
    <div className="px-4 py-2.5 flex items-start gap-2 border-t border-[var(--d2-border-subtle)] text-xs leading-relaxed text-[var(--d2-text-secondary)]">
      <Icon className="w-3.5 h-3.5 mt-[3px] flex-shrink-0 text-[var(--d2-text-muted)]" aria-hidden />
      <div className="min-w-0 space-y-2 max-h-40 overflow-y-auto">{children}</div>
    </div>
  )
}
