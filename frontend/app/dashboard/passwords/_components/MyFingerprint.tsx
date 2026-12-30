'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Copy, KeyRound } from 'lucide-react'
import { fingerprint, toBase64 } from '@/lib/crypto'
import { openAliasSender, type UserKeys } from '@/lib/userKeys'
import { Modal } from '../../_components/Modal'
import { Dropdown } from '../../biolink/components/Dropdown'
import { Action, Muted } from '../../ledger/_components/bits'
import { copy, Fingerprint } from './bits'

const printOf = async (keys: UserKeys, address?: string) =>
  fingerprint(toBase64(address ? (await openAliasSender(keys.aliasRoot, address)).publicKey : keys.publicKey))

export function MyFingerprint({ keys, mailbox, aliases = [], className, trigger }: {
  keys: UserKeys
  mailbox?: string
  aliases?: string[]
  className?: string
  trigger?: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [alias, setAlias] = useState('')
  const address = alias || mailbox

  useEffect(() => {
    let cancelled = false
    printOf(keys, address).then((print) => { if (!cancelled) setValue(print) })
    return () => { cancelled = true }
  }, [keys, address])

  return (
    <>
      {trigger ? trigger(() => setOpen(true)) : <Action variant="ghost" className={className} onClick={() => setOpen(true)}><KeyRound size={12} aria-hidden /> Show my fingerprint</Action>}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Your key fingerprint"
        icon={<KeyRound size={15} />}
        footer={<Action variant="ghost" onClick={() => copy(value, 'Fingerprint')} disabled={!value}><Copy size={13} aria-hidden /> Copy</Action>}
      >
        <div className="space-y-4">
          {aliases.length > 0 && (
            <Dropdown
              className="lg-dd"
              mono={false}
              value={alias}
              onChange={setAlias}
              options={[{ value: '', label: mailbox ?? 'Main address' }, ...aliases.map((own) => ({ value: own, label: own }))]}
            />
          )}
          <Fingerprint value={value} />
          <Muted>Read this out to anyone you share with. If they see the same one, it&apos;s really your key. {mailbox ? 'Each of your addresses has its own.' : "It's the same in Passwords and Ledger."}</Muted>
        </div>
      </Modal>
    </>
  )
}
