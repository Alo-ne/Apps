'use client'

import { useState, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Mail, Menu, ChevronLeft } from 'lucide-react'

import WebmailSidebar from './WebmailSidebar'
import EmailList from './EmailList'
import EmailViewer from './EmailViewer'
import ComposeEmail, { type SaveOpenRef } from './ComposeEmail'
import type { Email, EmailFolder } from '@/lib/webmail/types'
import { myAddressOf } from '@/lib/webmail/aliases'
import { getWebmailAliases, type Mailbox } from '@/lib/webmail/api'
import type { UserKeys } from '@/lib/userKeys'
import { StageLoading, useIsStageUp, useOpening } from '../../../../webmail-site/EnvelopeStage'

export function WebmailLoader({ left, overlay = false }: { left: number; overlay?: boolean }) {
  const [isOnStage] = useState(useIsStageUp())
  if (isOnStage) return <StageLoading />
  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={`${overlay ? 'absolute top-[var(--bar,3.5rem)]' : 'fixed top-14'} inset-0 z-30 flex items-center justify-center`}
      style={{ left, background: overlay ? 'var(--d2-bg-deep)' : undefined }}
    >
      <div className="flex flex-col items-center gap-3">
        <div
          className="w-10 h-10 rounded-full border-[3px] animate-spin"
          style={{ borderColor: 'var(--d2-primary-dim)', borderTopColor: 'var(--d2-primary)' }}
        />
        <p className="text-sm" style={{ color: 'var(--d2-text-muted)' }}>Loading webmail…</p>
      </div>
    </motion.div>
  )
}

export default function MailboxView({ mailbox, keys, userEmail, sidebarWidth, isMobile, onLock, saveOpenRef }: {
  mailbox: Mailbox
  keys?: UserKeys
  userEmail: string
  sidebarWidth: number
  isMobile: boolean
  onLock?: () => void
  saveOpenRef?: SaveOpenRef
}) {
  const [currentFolder, setCurrentFolder] = useState<EmailFolder>('inbox')
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null)
  const [isComposing, setIsComposing] = useState(false)
  const [composeProps, setComposeProps] = useState<{
    replyTo?: Email
    replyAll?: Email
    forwardFrom?: Email
    draft?: Email
    aliases?: string[]
  }>({})
  const [aliases, setAliases] = useState<string[] | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [countsReady, setCountsReady] = useState(false)
  const [listReady, setListReady] = useState(false)
  const markCountsReady = useCallback(() => setCountsReady(true), [])
  const markListReady = useCallback(() => setListReady(true), [])
  const isReady = countsReady && listReady
  const opening = useOpening(isReady)
  const loaderLeft = isMobile ? 0 : sidebarWidth

  const loadAliases = useCallback(() => getWebmailAliases().then(({ aliases }) => {
    setAliases(aliases ?? [])
    return aliases ?? []
  }, () => []), [])
  useEffect(() => { void loadAliases() }, [loadAliases])

  const handleFolderChange = (folder: EmailFolder) => {
    setCurrentFolder(folder)
    setSelectedEmail(null)
    setRemovedIds([])
  }

  const handleEmailSelect = async (email: Email | null) => {
    if (!email) { setSelectedEmail(null); return }
    setSelectedEmail(email)
    const showIfStillPicked = (full: Email) => setSelectedEmail((current) => current?.id === email.id ? full : current)
    try {
      showIfStillPicked({ originalTo: email.originalTo, ...await mailbox.getEmail(email.id, currentFolder) })
    } catch (error) {
      if (mailbox.isPrivate) showIfStillPicked({ ...email, problem: (error as Error).message })
    }
  }

  // Without the aliases a reply goes out from the main address
  const openCompose = async (props: typeof composeProps) => {
    setComposeProps({ ...props, aliases: aliases ?? await loadAliases() })
    setIsComposing(true)
  }
  const handleCompose = () => openCompose({})
  const handleReply = (e: Email) => openCompose({ replyTo: e })
  const handleReplyAll = (e: Email) => openCompose({ replyAll: e })
  const handleForward = (e: Email) => openCompose({ forwardFrom: e })
  const handleEditDraft = (e: Email) => openCompose({ draft: e })
  const handleCloseCompose = () => {
    setIsComposing(false)
    setComposeProps({})
    if (!composeProps.draft) return
    setSelectedEmail(null)
    setRefreshKey(k => k + 1)
  }

  const handleEmailSent = () => {
    setRefreshKey(k => k + 1)
    if (currentFolder === 'sent') {
      setCurrentFolder('inbox')
      setTimeout(() => setCurrentFolder('sent'), 100)
    }
  }

  const handleEmailDeleted = (id: string) => {
    setRemovedIds((ids) => [...ids, id])
    if (selectedEmail?.id === id) setSelectedEmail(null)
  }

  const handleRefresh = () => setRefreshKey(k => k + 1)

  return (
    <motion.div
      initial={opening ? false : { opacity: 0 }}
      animate={opening ? undefined : { opacity: 1 }}
      data-mailbox
      className="fixed inset-0 pt-[var(--bar,3.5rem)] pb-[var(--nav-space,88px)] min-[1100px]:landscape:pb-0 flex flex-row transition-[padding] duration-300"
      style={{
        ...opening?.style,
        paddingLeft: isMobile ? '0px' : `${sidebarWidth}px`,
        background: 'var(--d2-bg-deep)',
      }}
    >
      {opening?.sheet}
      <AnimatePresence>
        {!isReady && <WebmailLoader left={loaderLeft} overlay />}
      </AnimatePresence>

      <div className="hidden md:block">
        <WebmailSidebar
          currentFolder={currentFolder}
          onFolderChange={handleFolderChange}
          onCompose={handleCompose}
          userEmail={userEmail}
          onLock={onLock}
          keys={keys}
          aliases={aliases ?? []}
          onLoaded={markCountsReady}
        />
      </div>

      <div className="md:hidden">
        <WebmailSidebar
          currentFolder={currentFolder}
          onFolderChange={handleFolderChange}
          onCompose={handleCompose}
          userEmail={userEmail}
          onLock={onLock}
          keys={keys}
          aliases={aliases ?? []}
          isMobileOpen={isMobileSidebarOpen}
          onMobileClose={() => setIsMobileSidebarOpen(false)}
          onLoaded={markCountsReady}
        />
      </div>

      <div
        className={`${selectedEmail ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-80 lg:w-96 flex-shrink-0 h-full overflow-hidden`}
        style={{
          background: 'var(--d2-bg-deep)',
          borderRight: '1px solid var(--d2-border-subtle)',
        }}
      >
        <div
          className="md:hidden flex items-center gap-3 p-3"
          style={{ borderBottom: '1px solid var(--d2-border-subtle)' }}
        >
          <button
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-2 rounded-lg transition-colors"
            style={{
              background: 'var(--d2-surface)',
              border: '1px solid var(--d2-border-subtle)',
              color: 'var(--d2-text-muted)',
            }}
          >
            <Menu size={16} />
          </button>
          <span className="text-sm font-semibold capitalize" style={{ color: 'var(--d2-text)' }}>
            {currentFolder.replace('custom:', '')}
          </span>
        </div>
        <div className="flex-1 overflow-hidden">
          <EmailList
            mailbox={mailbox}
            userEmail={userEmail}
            aliases={aliases ?? []}
            address={address}
            onAddressChange={setAddress}
            key={`${currentFolder}-${refreshKey}`}
            folder={currentFolder}
            onEmailSelect={handleEmailSelect}
            selectedEmailId={selectedEmail?.id}
            onRefresh={mailbox.isPrivate ? undefined : handleRefresh}
            removedIds={mailbox.isPrivate ? removedIds : undefined}
            onLoaded={markListReady}
          />
        </div>
      </div>

      <div
        className={`${selectedEmail ? 'flex' : 'hidden md:flex'} flex-1 flex-col h-full overflow-hidden`}
        style={{ background: 'var(--d2-bg-deep)' }}
      >
        <AnimatePresence mode="wait">
          {selectedEmail ? (
            <motion.div
              key={selectedEmail.id}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="h-full flex flex-col"
            >
              <div
                className="md:hidden flex items-center gap-2 p-3"
                style={{ borderBottom: '1px solid var(--d2-border-subtle)', background: 'var(--d2-bg-deep)' }}
              >
                <button
                  onClick={() => setSelectedEmail(null)}
                  className="flex items-center gap-2 transition-colors text-sm"
                  style={{ color: 'var(--d2-text-muted)' }}
                >
                  <ChevronLeft size={16} />
                  Back to {currentFolder.replace('custom:', '')}
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <EmailViewer
                  mailbox={mailbox}
                  email={selectedEmail}
                  userEmail={userEmail}
                  myAddress={aliases?.length ? myAddressOf(selectedEmail, userEmail, aliases) : undefined}
                  onClose={() => setSelectedEmail(null)}
                  onReply={handleReply}
                  onReplyAll={handleReplyAll}
                  onForward={handleForward}
                  onDelete={handleEmailDeleted}
                  onEditDraft={handleEditDraft}
                />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full flex flex-col items-center justify-center"
            >
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
                style={{
                  background: 'var(--d2-surface)',
                  border: '1px solid var(--d2-border)',
                }}
              >
                <Mail size={22} style={{ color: 'var(--d2-text-faint)' }} />
              </div>
              <h2
                className="font-heading text-lg font-semibold mb-1"
                style={{ color: 'var(--d2-text-muted)', letterSpacing: '-0.015em' }}
              >
                Nothing selected
              </h2>
              <p className="text-sm" style={{ color: 'var(--d2-text-faint)' }}>
                Pick a message from the list to open it here.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {isComposing && (
          <ComposeEmail
            mailbox={mailbox}
            onClose={handleCloseCompose}
            replyTo={composeProps.replyTo}
            replyAll={composeProps.replyAll}
            forwardFrom={composeProps.forwardFrom}
            draft={composeProps.draft}
            userEmail={userEmail}
            aliases={composeProps.aliases ?? []}
            onSent={handleEmailSent}
            sidebarWidth={sidebarWidth}
            saveOpenRef={saveOpenRef}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}
