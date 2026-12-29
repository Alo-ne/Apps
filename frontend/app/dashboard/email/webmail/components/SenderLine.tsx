import { useState } from 'react'
import { AlertTriangle, ShieldCheck, ShieldQuestion } from 'lucide-react'
import type { SenderCheck } from '@/lib/webmail/types'
import { KeyPrint } from './DeliveryLine'

const TEXT: Record<SenderCheck, (address: string) => string> = {
  verified: (address) => `Encrypted and signed by ${address}`,
  passedOn: (address) => `Encrypted and signed by ${address}. You aren't in To or Cc, so you were in Bcc or someone else passed it on to you`,
  firstKey: (address) => `Encrypted and signed, but this is the first private mail from ${address}, so their key hasn't been compared yet`,
  unsigned: (address) => `This isn't signed, so it may not be from ${address}`,
  invalid: (address) => `The signature is wrong, so this may not be from ${address}`,
  otherKey: (address) => `This is signed with a different key than ${address} uses now, or than the one you know. Ask them another way if they sent it`,
  unknown: (address) => `This is signed, but ${address} has no private mailbox now, so we can't tell if it's their key`,
  unchecked: () => "Who sent this couldn't be checked right now. Close it and open it again to try once more",
}

const SIGNED: SenderCheck[] = ['verified', 'passedOn', 'firstKey']

export default function SenderLine({ check, address, publicKey }: { check: SenderCheck; address: string; publicKey?: Uint8Array<ArrayBuffer> }) {
  const [showKey, setShowKey] = useState(false)
  const isSigned = SIGNED.includes(check)
  const Icon = check === 'firstKey' ? ShieldQuestion : isSigned ? ShieldCheck : AlertTriangle
  return (
    <div className={`mt-1.5 text-xs ${isSigned ? 'text-[var(--d2-text-secondary)]' : 'text-red-400'}`}>
      <p role={isSigned ? undefined : 'alert'} className="flex items-start gap-1.5">
        <Icon className="w-3.5 h-3.5 mt-px flex-shrink-0" aria-hidden />
        <span>
          {TEXT[check](address)}
          {isSigned && publicKey && (
            <>
              {'. '}
              <button
                type="button"
                aria-expanded={showKey}
                onClick={() => setShowKey(!showKey)}
                className="font-semibold text-[var(--d2-primary-light)] hover:text-[var(--d2-text)] transition-colors"
              >
                {showKey ? 'Hide fingerprint' : 'Compare fingerprint'}
              </button>
            </>
          )}
        </span>
      </p>
      {showKey && publicKey && (
        <div className="mt-2 ml-5 space-y-1.5">
          <KeyPrint address={address} publicKey={publicKey} />
          <p className="text-[var(--d2-text-muted)]">Ask them another way to read you the fingerprint shown in their webmail. If it&apos;s the same, nobody else could have written this.</p>
        </div>
      )}
    </div>
  )
}
