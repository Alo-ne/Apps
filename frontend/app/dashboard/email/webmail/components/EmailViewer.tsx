"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Reply,
  ReplyAll,
  Forward,
  Trash2,
  Archive,
  Star,
  MoreHorizontal,
  PenLine,
  Download,
  Paperclip,
  ChevronDown,
  Mail,
  AlertTriangle,
  FileText,
  Image,
  File,
  Clock,
  User,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Email, Attachment } from "@/lib/webmail/types";
import AliasPill from "./AliasPill";
import SenderLine from "./SenderLine";
import ConfirmPermanentDelete from "./ConfirmPermanentDelete";
import { saveBlob } from "@/lib/saveBlob";
import { downloadEml, formatEmailDate, formatSize, getDisplayName, type Mailbox } from "@/lib/webmail/api";

interface EmailViewerProps {
  mailbox: Mailbox;
  email: Email;
  userEmail: string;
  myAddress?: string;
  onClose: () => void;
  onReply: (email: Email) => void;
  onReplyAll: (email: Email) => void;
  onForward: (email: Email) => void;
  onDelete: (id: string) => void;
  onEditDraft: (email: Email) => void;
}

type ViewMode = 'text' | 'html';

function linkifyText(text: string): React.ReactNode[] {
  const urlPattern = /<(https?:\/\/[^\s>]+)>|(https?:\/\/[^\s<>\])]+)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlPattern.exec(text)) !== null) {
    const url = match[1] || match[2];
    const fullMatch = match[0];
    const startIndex = match.index;

    if (startIndex > lastIndex) {
      parts.push(text.slice(lastIndex, startIndex));
    }

    const displayUrl = url.length > 50 ? url.slice(0, 50) + '...' : url;

    parts.push(
      <a
        key={startIndex}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--d2-primary-light)] hover:underline break-all"
      >
        {displayUrl}
      </a>
    );

    lastIndex = startIndex + fullMatch.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}

export default function EmailViewer({
  mailbox,
  email,
  userEmail,
  myAddress,
  onClose,
  onReply,
  onReplyAll,
  onForward,
  onDelete,
  onEditDraft,
}: EmailViewerProps) {
  const { markAsUnread, starEmails, unstarEmails, trashEmails, deleteEmails, archiveEmails, downloadAttachment, getEmailRaw } = mailbox;
  const [viewMode, setViewMode] = useState<ViewMode>(email.body.html ? 'html' : 'text');
  const [showDetails, setShowDetails] = useState(false);
  const [isStarred, setIsStarred] = useState(email.isStarred);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(400);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const hasPrivateHtml = mailbox.isPrivate && !!email.body.html;
  useEffect(() => {
    setViewMode(email.body.html ? 'html' : 'text');
    setIsStarred(email.isStarred);
    setShowDetails(false);
    setIframeHeight(400);
  }, [email.id, email.isStarred, hasPrivateHtml, email.body.html]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleIframeLoad = () => {
    const contentLength = email.body.html?.length || 0;
    const estimatedHeight = Math.max(400, Math.min(contentLength / 5, 1200));
    setIframeHeight(estimatedHeight);
  };

  const handleStar = async () => {
    try {
      if (isStarred) {
        await unstarEmails([email.id], email.folder);
      } else {
        await starEmails([email.id], email.folder);
      }
      setIsStarred(!isStarred);
      toast.success(isStarred ? 'Removed from starred' : 'Added to starred');
    } catch (err) {
      toast.error('Failed to update star');
    }
  };

  const handleMarkUnread = async () => {
    try {
      await markAsUnread([email.id], email.folder);
      toast.success('Marked as unread');
      onClose();
    } catch (err) {
      toast.error('Failed to mark as unread');
    }
  };

  const handleArchive = async () => {
    try {
      await archiveEmails([email.id], email.folder);
      toast.success('Email archived');
      onDelete(email.id);
      onClose();
    } catch (err) {
      toast.error('Failed to archive email');
    }
  };

  const handleTrash = async () => {
    if (email.folder === 'trash') {
      setConfirmingDelete(true);
      return;
    }
    try {
      await trashEmails([email.id], email.folder);
      toast.success('Moved to trash');
      onDelete(email.id);
      onClose();
    } catch (err) {
      toast.error('Failed to delete email');
    }
  };

  const confirmPermanentDelete = async () => {
    setDeleting(true);
    try {
      await deleteEmails([email.id], email.folder);
      toast.success('Deleted permanently');
      setConfirmingDelete(false);
      onDelete(email.id);
      onClose();
    } catch {
      toast.error('Failed to delete email');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadRaw = async () => {
    try {
      downloadEml(await getEmailRaw(email.id, email.folder), email.subject || 'email');
      toast.success('Email downloaded');
    } catch (err) {
      toast.error('Failed to download email');
    }
  };

  const handleDownloadAttachment = async (attachment: Attachment) => {
    try {
      saveBlob(await downloadAttachment(email.id, attachment.id, email.folder), attachment.filename);
    } catch (err) {
      toast.error('Failed to download attachment');
    }
  };

  const getAttachmentIcon = (contentType: string) => {
    if (contentType.startsWith('image/')) return Image;
    if (contentType.startsWith('text/') || contentType === 'application/pdf') return FileText;
    return File;
  };

  const formatFullDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const emailTextColor =
    typeof window !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--d2-text').trim() || '#e0e0e0'
      : '#e0e0e0';

  const htmlContent = email.body.html ? `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline' https:; font-src https: data:; img-src https: data:; upgrade-insecure-requests">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          font-size: 14px;
          line-height: 1.6;
          color: ${emailTextColor};
          background: transparent;
          margin: 0;
          padding: 16px;
        }
        a { color: #8b5cf6; }
        img { max-width: 100%; height: auto; }
        pre, code {
          background: rgba(127,127,127,0.15);
          padding: 2px 6px;
          border-radius: 4px;
          overflow-x: auto;
        }
        blockquote {
          border-left: 3px solid #8b5cf6;
          margin: 8px 0;
          padding-left: 12px;
          color: #a0a0a0;
        }
        table { border-collapse: collapse; }
        td, th { border: 1px solid rgba(127,127,127,0.3); padding: 8px; }
      </style>
    </head>
    <body>${email.body.html}</body>
    </html>
  ` : '';

  const canEdit = mailbox.isPrivate && email.isDraft;
  const showsHtml = (viewMode === 'html' || !email.body.text) && !!email.body.html;

  return (
    <div className="h-full flex flex-col bg-[var(--d2-bg)]">
      <div className="flex-shrink-0 px-6 py-4 border-b border-[var(--d2-border-subtle)]">
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1">
            <motion.button
              onClick={() => canEdit ? onEditDraft(email) : onReply(email)}
              disabled={canEdit && (!email.isLoaded || !!email.problem)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--d2-primary-dim)] text-[var(--d2-primary-light)] hover:bg-[var(--d2-surface-active)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              {canEdit ? <PenLine className="w-4 h-4" /> : <Reply className="w-4 h-4" />}
              <span className="text-sm font-medium">{canEdit ? 'Edit draft' : 'Reply'}</span>
            </motion.button>

            <button
              onClick={() => onReplyAll(email)}
              className="p-2 rounded-lg hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              title="Reply All"
            >
              <ReplyAll className="w-4 h-4" />
            </button>

            <button
              onClick={() => onForward(email)}
              className="p-2 rounded-lg hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              title="Forward"
            >
              <Forward className="w-4 h-4" />
            </button>

            <button
              onClick={handleStar}
              className={`p-2 rounded-lg transition-colors ${
                isStarred
                  ? 'text-yellow-400 hover:bg-yellow-400/10'
                  : 'text-[var(--d2-text-secondary)] hover:text-yellow-400 hover:bg-[var(--d2-surface-hover)]'
              }`}
              title={isStarred ? 'Remove star' : 'Add star'}
            >
              <Star className={`w-4 h-4 ${isStarred ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={handleArchive}
              className="p-2 rounded-lg hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              title="Archive"
            >
              <Archive className="w-4 h-4" />
            </button>

            <button
              onClick={handleTrash}
              className="p-2 rounded-lg hover:bg-red-500/10 text-[var(--d2-text-secondary)] hover:text-red-400 transition-colors"
              title={email.folder === 'trash' ? 'Delete permanently' : 'Delete'}
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <div className="relative" ref={moreMenuRef}>
              <button
                onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                className="p-2 rounded-lg hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              <AnimatePresence>
                {isMoreMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    className="absolute right-0 mt-2 w-48 py-1 bg-[var(--d2-bg-elevated)] border border-[var(--d2-border)] rounded-xl shadow-2xl z-50"
                  >
                    <button
                      onClick={handleMarkUnread}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] hover:bg-[var(--d2-surface)] transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                      Mark as unread
                    </button>
                    <button
                      onClick={handleDownloadRaw}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] hover:bg-[var(--d2-surface)] transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      Download email
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <h1 className="text-xl font-bold text-[var(--d2-text)] mb-4">
          {email.problem ? "This email can't be opened" : email.subject || '(No subject)'}
        </h1>

        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[var(--d2-primary-dim)] flex items-center justify-center flex-shrink-0">
            <User className="w-5 h-5 text-[var(--d2-primary-light)]" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-[var(--d2-text)] truncate">
                  {getDisplayName(email.from)}
                </span>
                <span className="text-xs text-[var(--d2-text-muted)] truncate">
                  &lt;{email.from.address}&gt;
                </span>
              </div>
              <span className="text-xs text-[var(--d2-text-muted)] flex-shrink-0 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatEmailDate(email.date)}
              </span>
            </div>

            <button
              onClick={() => setShowDetails(!showDetails)}
              className="flex items-center gap-1 text-xs text-[var(--d2-text-muted)] hover:text-[var(--d2-text-secondary)] transition-colors mt-1"
            >
              <span>
                to {email.to.map(t => getDisplayName(t)).join(', ')}
                {email.cc && email.cc.length > 0 && `, +${email.cc.length} CC`}
              </span>
              <ChevronDown className={`w-3 h-3 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
            </button>
            {myAddress && (
              <div className="mt-1.5 flex">
                <AliasPill address={myAddress} isMailbox={myAddress === userEmail} />
              </div>
            )}
            {email.sender && <SenderLine check={email.sender} address={email.from.address} publicKey={email.senderKey} />}

            <AnimatePresence>
              {showDetails && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 p-3 bg-[var(--d2-surface)] rounded-lg space-y-2 text-xs">
                    <div className="flex gap-2">
                      <span className="text-[var(--d2-text-muted)] w-12">From:</span>
                      <span className="text-[var(--d2-text-secondary)]">
                        {email.from.name && `${email.from.name} `}&lt;{email.from.address}&gt;
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-[var(--d2-text-muted)] w-12">To:</span>
                      <span className="text-[var(--d2-text-secondary)]">
                        {email.to.map(t => `${t.name ? `${t.name} ` : ''}<${t.address}>`).join(', ')}
                      </span>
                    </div>
                    {email.cc && email.cc.length > 0 && (
                      <div className="flex gap-2">
                        <span className="text-[var(--d2-text-muted)] w-12">CC:</span>
                        <span className="text-[var(--d2-text-secondary)]">
                          {email.cc.map(t => `${t.name ? `${t.name} ` : ''}<${t.address}>`).join(', ')}
                        </span>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <span className="text-[var(--d2-text-muted)] w-12">Date:</span>
                      <span className="text-[var(--d2-text-secondary)]">{formatFullDate(email.date)}</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {email.body.html && email.body.text && (
        <div className="px-6 py-2 border-b border-[var(--d2-border-subtle)] flex items-center gap-2">
          <span className="text-xs text-[var(--d2-text-muted)]">View:</span>
          <div className="flex items-center bg-[var(--d2-surface)] rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('html')}
              className={`px-3 py-1 rounded text-xs transition-colors ${
                viewMode === 'html'
                  ? 'bg-[var(--d2-primary)] text-white'
                  : 'text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)]'
              }`}
            >
              HTML
            </button>
            <button
              onClick={() => setViewMode('text')}
              className={`px-3 py-1 rounded text-xs transition-colors ${
                viewMode === 'text'
                  ? 'bg-[var(--d2-primary)] text-white'
                  : 'text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)]'
              }`}
            >
              Plain Text
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="p-6">
          {email.problem ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-[var(--d2-text)]">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--d2-text-muted)]" />
              {email.problem}
            </p>
          ) : showsHtml ? (
            <iframe
              ref={iframeRef}
              srcDoc={htmlContent}
              onLoad={handleIframeLoad}
              sandbox=""
              className="w-full border-0 rounded-lg bg-transparent"
              style={{ height: `${iframeHeight}px` }}
              title="Email content"
            />
          ) : (
            <pre className="text-[var(--d2-text)] text-sm whitespace-pre-wrap font-sans leading-relaxed">
              {email.body.text ? linkifyText(email.body.text) : 'No content available'}
            </pre>
          )}
        </div>

        {email.attachments.length > 0 && (
          <div className="px-6 pb-6">
            <div className="border-t border-[var(--d2-border-subtle)] pt-4">
              <div className="flex items-center gap-2 mb-3">
                <Paperclip className="w-4 h-4 text-[var(--d2-text-muted)]" />
                <span className="text-sm text-[var(--d2-text-muted)]">
                  {email.attachments.length} attachment{email.attachments.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {email.attachments.map((attachment) => {
                  const Icon = getAttachmentIcon(attachment.contentType);
                  return (
                    <motion.button
                      key={attachment.id}
                      onClick={() => handleDownloadAttachment(attachment)}
                      className="flex items-center gap-3 p-3 bg-[var(--d2-surface)] rounded-lg hover:bg-[var(--d2-surface-hover)] transition-colors text-left"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <div className="p-2 rounded-lg bg-[var(--d2-primary-dim)]">
                        <Icon className="w-5 h-5 text-[var(--d2-primary-light)]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-[var(--d2-text)] truncate">{attachment.filename}</p>
                        <p className="text-xs text-[var(--d2-text-muted)]">{formatSize(attachment.size)}</p>
                      </div>
                      <Download className="w-4 h-4 text-[var(--d2-text-muted)]" />
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmPermanentDelete
        open={confirmingDelete}
        count={1}
        busy={deleting}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={confirmPermanentDelete}
      />
    </div>
  );
}
