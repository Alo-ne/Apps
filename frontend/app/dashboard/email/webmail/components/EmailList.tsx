"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  RefreshCw,
  Search,
  Trash2,
  Archive,
  Mail,
  MailOpen,
  Star,
  X,
  Inbox,
  AlertCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import AliasFilter from "./AliasFilter";
import AliasPill from "./AliasPill";
import EmailListItem from "./EmailListItem";
import ConfirmPermanentDelete from "./ConfirmPermanentDelete";
import LogoLoader from "../../../_components/LogoLoader";
import type { Email, EmailFolder, EmailListResponse } from "@/lib/webmail/types";
import { myAddressOf } from "@/lib/webmail/aliases";
import { hasWebmailSession, type Mailbox } from "@/lib/webmail/api";

interface EmailListProps {
  mailbox: Mailbox;
  userEmail: string;
  aliases: string[];
  address: string | null;
  onAddressChange: (address: string | null) => void;
  folder: EmailFolder;
  onEmailSelect: (email: Email | null) => void;
  selectedEmailId?: string;
  onRefresh?: () => void;
  removedIds?: string[];
  onLoaded?: () => void;
}

export default function EmailList({
  mailbox,
  userEmail,
  aliases,
  address,
  onAddressChange,
  folder,
  onEmailSelect,
  selectedEmailId,
  onRefresh,
  removedIds,
  onLoaded,
}: EmailListProps) {
  const [loaded, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const LIMIT = 25;
  const emails = removedIds?.length ? loaded.filter(({ id }) => !removedIds.includes(id)) : loaded;
  const { markAsRead, markAsUnread, starEmails, unstarEmails, trashEmails, deleteEmails, archiveEmails } = mailbox;

  const requests = useRef(0);
  const fetchEmails = useCallback(async (nextPage = 1, refresh = false) => {
    const reset = nextPage === 1;
    const request = ++requests.current;
    try {
      setLoading(true);

      const response: EmailListResponse = await mailbox.getEmails({
        folder,
        page: nextPage,
        limit: LIMIT,
        search: searchQuery || undefined,
        address: address ?? undefined,
        refresh,
      });
      if (request !== requests.current) return;

      if (reset) {
        setEmails(response.emails);
      } else {
        setEmails(prev => [...prev, ...response.emails.filter(({ id }) => !prev.some(e => e.id === id))]);
      }

      setPage(nextPage);

      setTotal(response.total);
      setHasMore(response.hasMore);
      setError(null);
      return true;
    } catch (err) {
      if (request !== requests.current) return false;
      const message = err instanceof Error && err.message ? err.message : "Failed to load emails";
      if (reset) setError(message);
      toast.error(message);
      return false;
    } finally {
      if (request === requests.current) {
        setLoading(false);
        setIsRefreshing(false);
        onLoaded?.();
      }
    }
  }, [mailbox, folder, searchQuery, address, onLoaded]);

  useEffect(() => {
    fetchEmails(1, true);
    setSelectedIds(new Set());
    onEmailSelect(null);
  }, [folder]);

  const filters = JSON.stringify([searchQuery, address]);
  const searched = useRef(filters);
  useEffect(() => {
    if (searched.current === filters) return;
    const timer = setTimeout(() => {
      searched.current = filters;
      fetchEmails();
      setSelectedIds(new Set());
    }, 300);
    return () => clearTimeout(timer);
  }, [filters]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    const ok = await fetchEmails(1, true);
    if (!ok) return;
    onRefresh?.();
    toast.success("Inbox refreshed");
  };

  const loadMore = () => {
    if (hasMore && !loading) {
      fetchEmails(page + 1);
    }
  };

  const handleSelectAll = () => {
    if (selectedIds.size === emails.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(emails.map(e => e.id)));
    }
  };

  const handleSelect = (id: string, checked: boolean) => {
    const newSelection = new Set(selectedIds);
    if (checked) {
      newSelection.add(id);
    } else {
      newSelection.delete(id);
    }
    setSelectedIds(newSelection);
  };

  // The list moves down on a hold, so letting go can land on another email
  const isReleasing = useRef(false);
  const handleHold = (id: string) => {
    isReleasing.current = true;
    navigator.vibrate?.(10);
    handleSelect(id, true);
  };
  const ignoreRelease = (e: React.MouseEvent) => {
    if (isReleasing.current) e.stopPropagation();
  };

  const handleStar = async (id: string) => {
    const email = emails.find(e => e.id === id);
    if (!email) return;

    try {
      if (email.isStarred) {
        await unstarEmails([id], folder);
      } else {
        await starEmails([id], folder);
      }

      setEmails(prev =>
        prev.map(e =>
          e.id === id ? { ...e, isStarred: !e.isStarred } : e
        )
      );
    } catch (err) {
      toast.error("Failed to update star");
    }
  };

  const handleBulkAction = async (action: 'read' | 'unread' | 'trash' | 'archive' | 'star') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      switch (action) {
        case 'read':
          await markAsRead(ids, folder);
          setEmails(prev => prev.map(e =>
            selectedIds.has(e.id) ? { ...e, isRead: true } : e
          ));
          toast.success(`Marked ${ids.length} email${ids.length > 1 ? 's' : ''} as read`);
          break;
        case 'unread':
          await markAsUnread(ids, folder);
          setEmails(prev => prev.map(e =>
            selectedIds.has(e.id) ? { ...e, isRead: false } : e
          ));
          toast.success(`Marked ${ids.length} email${ids.length > 1 ? 's' : ''} as unread`);
          break;
        case 'trash':
          if (folder === 'trash') {
            setConfirmingDelete(true);
            return;
          }
          await trashEmails(ids, folder);
          setEmails(prev => prev.filter(e => !selectedIds.has(e.id)));
          toast.success(`Moved ${ids.length} email${ids.length > 1 ? 's' : ''} to trash`);
          break;
        case 'archive':
          await archiveEmails(ids, folder);
          setEmails(prev => prev.filter(e => !selectedIds.has(e.id)));
          toast.success(`Archived ${ids.length} email${ids.length > 1 ? 's' : ''}`);
          break;
        case 'star':
          await starEmails(ids, folder);
          setEmails(prev => prev.map(e =>
            selectedIds.has(e.id) ? { ...e, isStarred: true } : e
          ));
          toast.success(`Starred ${ids.length} email${ids.length > 1 ? 's' : ''}`);
          break;
      }
      setSelectedIds(new Set());
    } catch (err) {
      toast.error("Failed to perform action");
    }
  };

  const confirmPermanentDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      await deleteEmails(ids, folder);
      setEmails(prev => prev.filter(e => !selectedIds.has(e.id)));
      toast.success(`Deleted ${ids.length} email${ids.length > 1 ? 's' : ''} permanently`);
      setSelectedIds(new Set());
      setConfirmingDelete(false);
    } catch {
      toast.error("Failed to delete");
    } finally {
      setDeleting(false);
    }
  };

  const handleEmailClick = (email: Email) => {
    onEmailSelect(email);
    if (!email.isRead) {
      markAsRead([email.id], folder).then(() => {
        setEmails(prev =>
          prev.map(e => e.id === email.id ? { ...e, isRead: true } : e)
        );
      }).catch(() => toast.error("Failed to mark email as read"));
    }
  };

  const folderLabels: Record<EmailFolder, string> = {
    inbox: 'Inbox',
    sent: 'Sent',
    drafts: 'Drafts',
    trash: 'Trash',
    starred: 'Starred',
    spam: 'Spam',
    archive: 'Archive',
  };
  const folderLabel = folderLabels[folder] ?? folder.replace('custom:', '');

  return (
    <div
      onPointerDownCapture={() => { isReleasing.current = false; }}
      onClickCapture={ignoreRelease}
      className="h-full flex flex-col bg-[var(--d2-bg)] border-r border-[var(--d2-border-subtle)]"
    >
      <div className="p-4 border-b border-[var(--d2-border-subtle)]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-[var(--d2-text)]">
            {folderLabel}
          </h2>
          <motion.button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-lg bg-[var(--d2-primary-dim)] text-[var(--d2-primary-light)] hover:bg-[var(--d2-surface-active)] transition-colors disabled:opacity-50"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </motion.button>
        </div>

        <div className="relative flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--d2-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search emails..."
              className="w-full pl-10 pr-10 py-2 rounded-xl bg-[var(--d2-input)] border border-[var(--d2-input-border)] text-[var(--d2-text)] text-sm placeholder:text-[var(--d2-text-muted)] focus:outline-none focus:border-[var(--d2-border-accent)] transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-[var(--d2-surface-hover)] transition-colors"
              >
                <X className="w-4 h-4 text-[var(--d2-text-muted)]" />
              </button>
            )}
          </div>
          {aliases.length > 0 && <AliasFilter userEmail={userEmail} aliases={aliases} address={address} onChange={onAddressChange} />}
        </div>
        {address && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--d2-text-muted)]">
            <span className="flex-shrink-0">Only showing</span>
            <AliasPill address={address} isMailbox={address === userEmail} />
            <button
              onClick={() => onAddressChange(null)}
              aria-label="Show all mail"
              title="Show all mail"
              className="flex-shrink-0 p-1 rounded hover:bg-[var(--d2-surface-hover)] hover:text-[var(--d2-text)] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {mailbox.isPrivate && (searchQuery || address) && (
          <p className="mt-2 text-xs text-[var(--d2-text-muted)]">
            Only looks in mail you&apos;ve opened the list for in this folder, not the whole mailbox.{hasMore && ' Load more to search further back.'}
          </p>
        )}
      </div>

      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-[var(--d2-border-subtle)]"
          >
            <div className="p-2 flex items-center gap-2 bg-[var(--d2-surface-active)]">
              <span className="text-xs text-[var(--d2-text-secondary)] px-2">
                {selectedIds.size} selected
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleBulkAction('read')}
                  className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
                  title="Mark as read"
                >
                  <MailOpen className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleBulkAction('unread')}
                  className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
                  title="Mark as unread"
                >
                  <Mail className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleBulkAction('star')}
                  className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-yellow-400 transition-colors"
                  title="Star"
                >
                  <Star className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleBulkAction('archive')}
                  className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
                  title="Archive"
                >
                  <Archive className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleBulkAction('trash')}
                  className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-red-400 transition-colors"
                  title={folder === 'trash' ? 'Delete permanently' : 'Delete'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="ml-auto text-xs text-[var(--d2-primary-light)] hover:text-[var(--d2-text)] transition-colors"
              >
                Clear selection
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="px-4 py-2 border-b border-[var(--d2-border-subtle)] flex items-center gap-2">
        <div
          onClick={handleSelectAll}
          className={`
            w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors
            ${selectedIds.size === emails.length && emails.length > 0
              ? 'bg-[var(--d2-primary)] border-[var(--d2-primary)]'
              : selectedIds.size > 0
                ? 'bg-[var(--d2-primary)] border-[var(--d2-primary)]'
                : 'border-[var(--d2-border)] hover:border-[var(--d2-border-accent)]'
            }
          `}
        >
          {selectedIds.size > 0 && (
            <motion.svg
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="w-2.5 h-2.5 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              {selectedIds.size === emails.length ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M20 12H4" />
              )}
            </motion.svg>
          )}
        </div>
        <span className="text-xs text-[var(--d2-text-muted)]">
          {emails.length > 0 ? `${emails.length} of ${total}` : 'No emails'}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading && emails.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <LogoLoader label="Loading emails" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 px-4">
            <AlertCircle className="w-12 h-12 text-red-400/50" />
            <p className="text-[var(--d2-text-secondary)] text-sm text-center">{error}</p>
            <button
              onClick={() => (hasWebmailSession() ? fetchEmails() : window.location.reload())}
              className="px-4 py-2 rounded-lg bg-[var(--d2-primary-dim)] text-[var(--d2-primary-light)] text-sm hover:bg-[var(--d2-surface-active)] transition-colors"
            >
              Try again
            </button>
          </div>
        ) : emails.length === 0 && !hasMore ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 px-4">
            <Inbox className="w-12 h-12 text-[var(--d2-text-faint)]" />
            <p className="text-[var(--d2-text-muted)] text-sm text-center">
              {searchQuery
                ? `No emails found for "${searchQuery}"`
                : `No emails in ${folderLabel.toLowerCase()}${address ? ` for ${address}` : ''}`
              }
            </p>
          </div>
        ) : (
          <>
            {emails.map((email, index) => (
              <EmailListItem
                key={`${folder}-${email.id}-${index}`}
                email={email}
                userEmail={userEmail}
                myAddress={aliases.length ? myAddressOf(email, userEmail, aliases) : undefined}
                isSelected={selectedIds.has(email.id)}
                isSelecting={selectedIds.size > 0}
                isActive={email.id === selectedEmailId}
                onHold={handleHold}
                onSelect={handleSelect}
                onClick={handleEmailClick}
                onStar={handleStar}
              />
            ))}

            {emails.length === 0 && (
              <p className="px-4 pt-8 pb-2 text-sm text-center text-[var(--d2-text-muted)]">
                {searchQuery ? `No emails found for "${searchQuery}" so far` : 'Nothing left on this page'}
              </p>
            )}

            {hasMore && (
              <div className="p-4">
                <button
                  onClick={loadMore}
                  disabled={loading}
                  className="w-full py-2 rounded-lg bg-[var(--d2-surface)] text-[var(--d2-text-secondary)] text-sm hover:bg-[var(--d2-surface-hover)] transition-colors disabled:opacity-50"
                >
                  {loading ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmPermanentDelete
        open={confirmingDelete}
        count={selectedIds.size}
        busy={deleting}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={confirmPermanentDelete}
      />
    </div>
  );
}
