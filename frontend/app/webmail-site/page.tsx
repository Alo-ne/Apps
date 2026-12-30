'use client'

import ServiceSite from '@/components/ServiceSite'
import WebmailPage from '../dashboard/email/webmail/page'
import EnvelopeStage, { EnvelopeHost } from './EnvelopeStage'

const PRIVATE_MAILBOX_STEPS = 12

export default function WebmailSite() {
  return (
    <EnvelopeHost>
      <ServiceSite name="Mail" stage={EnvelopeStage} loadingSteps={PRIVATE_MAILBOX_STEPS}><WebmailPage /></ServiceSite>
    </EnvelopeHost>
  )
}
