'use client'

import ServiceSite from '@/components/ServiceSite'
import WebmailPage from '../dashboard/email/webmail/page'
import EnvelopeStage, { EnvelopeHost } from './EnvelopeStage'

export default function WebmailSite() {
  return (
    <EnvelopeHost>
      <ServiceSite name="Mail" stage={EnvelopeStage}><WebmailPage /></ServiceSite>
    </EnvelopeHost>
  )
}
