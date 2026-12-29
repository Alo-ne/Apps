"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Inbox,
  Send,
  FileEdit,
  Trash2,
  Star,
  Archive,
  AlertOctagon,
  Plus,
  RefreshCw,
  Settings,
  Folder,
  Lock,
  KeyRound,
  Moon,
  Sun,
} from "lucide-react";
import { AnimatePresence } from "framer-motion";
import Link from "next/link";
import type { UserKeys } from "@/lib/userKeys";
import type { EmailFolder } from "@/lib/webmail/types";
import { useD2Theme } from "../../../_components/ThemeProvider";
import { MyFingerprint } from "../../../passwords/_components/MyFingerprint";
import { getFolderCounts } from "@/lib/webmail/api";

interface WebmailSidebarProps {
  currentFolder: EmailFolder;
  onFolderChange: (folder: EmailFolder) => void;
  onCompose: () => void;
  userEmail: string | null;
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
  onLoaded?: () => void;
  onLock?: () => void;
  keys?: UserKeys;
  aliases?: string[];
}

interface FolderItem {
  id: EmailFolder;
  label: string;
  icon: typeof Inbox;
  color?: string;
}

const folders: FolderItem[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'starred', label: 'Starred', icon: Star, color: 'text-yellow-400' },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileEdit },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'spam', label: 'Spam', icon: AlertOctagon },
  { id: 'trash', label: 'Trash', icon: Trash2, color: 'text-red-400' },
];

export default function WebmailSidebar({
  currentFolder,
  onFolderChange,
  onCompose,
  userEmail,
  isMobileOpen,
  onMobileClose,
  onLoaded,
  onLock,
  keys,
  aliases,
}: WebmailSidebarProps) {
  const { isDark, toggle } = useD2Theme();
  const [counts, setCounts] = useState<Record<EmailFolder, { total: number; unread: number }>>({
    inbox: { total: 0, unread: 0 },
    sent: { total: 0, unread: 0 },
    drafts: { total: 0, unread: 0 },
    trash: { total: 0, unread: 0 },
    starred: { total: 0, unread: 0 },
    spam: { total: 0, unread: 0 },
    archive: { total: 0, unread: 0 },
  });
  const [loadingCounts, setLoadingCounts] = useState(true);
  const ownFolders = (Object.keys(counts) as EmailFolder[]).filter((id) => id.startsWith('custom:'))
    .map((id): FolderItem => ({ id, label: id.slice('custom:'.length), icon: Folder }));

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const folderCounts = await getFolderCounts();
        const countsMap: Record<EmailFolder, { total: number; unread: number }> = {
          inbox: { total: 0, unread: 0 },
          sent: { total: 0, unread: 0 },
          drafts: { total: 0, unread: 0 },
          trash: { total: 0, unread: 0 },
          starred: { total: 0, unread: 0 },
          spam: { total: 0, unread: 0 },
          archive: { total: 0, unread: 0 },
        };

        folderCounts.forEach(fc => {
          countsMap[fc.folder] = { total: fc.total, unread: fc.unread };
        });

        setCounts(countsMap);
      } catch (err) {
        console.error('Failed to fetch folder counts:', err);
      } finally {
        setLoadingCounts(false);
        onLoaded?.();
      }
    };

    if (userEmail) {
      fetchCounts();
      const interval = setInterval(fetchCounts, 60000);
      return () => clearInterval(interval);
    }
  }, [userEmail]);

  const handleFolderClick = (folderId: EmailFolder) => {
    onFolderChange(folderId);
    if (onMobileClose) {
      onMobileClose();
    }
  };

  return (
    <>
      <AnimatePresence>
        {isMobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="md:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
            onClick={onMobileClose}
          />
        )}
      </AnimatePresence>

      <motion.div
        className={`
          w-64 md:h-full flex flex-col bg-[var(--d2-sidebar)] border-r border-[var(--d2-border-subtle)]
          md:relative md:translate-x-0
          fixed top-[var(--bar,3.5rem)] bottom-0 pb-[var(--nav-space,88px)] left-0 z-50 md:top-auto md:bottom-auto md:pb-0 md:z-auto
          transition-transform duration-300 ease-in-out
          ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
        style={{ paddingTop: isMobileOpen ? '0' : undefined }}
      >
        <div className="p-4 border-b border-[var(--d2-border-subtle)]">
          <motion.button
            onClick={() => {
              onCompose();
              if (onMobileClose) onMobileClose();
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-[var(--d2-primary)] text-white rounded-xl font-semibold hover:bg-[var(--d2-primary-light)] transition-colors shadow-lg shadow-[var(--d2-primary-glow)]"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Plus className="w-5 h-5" />
            Compose
          </motion.button>
        </div>

      {userEmail && (
        <div className="px-4 py-3 border-b border-[var(--d2-border-subtle)]">
          <p className="text-xs text-[var(--d2-text-muted)] mb-1">Logged in as</p>
          <p className="text-sm text-[var(--d2-text)] font-medium truncate">{userEmail}</p>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto p-2">
        <ul className="space-y-1">
          {[...folders, ...ownFolders].map((folder) => {
            const isActive = currentFolder === folder.id;
            const unreadCount = counts[folder.id]?.unread || 0;
            const Icon = folder.icon;

            return (
              <li key={folder.id}>
                <motion.button
                  onClick={() => handleFolderClick(folder.id)}
                  className={`
                    w-full flex items-center gap-3 px-3 py-2.5 rounded-xl
                    transition-all duration-200 group relative
                    ${isActive
                      ? 'bg-[var(--d2-primary-dim)] text-[var(--d2-text)]'
                      : 'text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] hover:bg-[var(--d2-surface)]'
                    }
                  `}
                  whileTap={{ scale: 0.98 }}
                >
                  {isActive && (
                    <motion.div
                      layoutId="activeFolder"
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[var(--d2-primary)] rounded-r"
                      transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                    />
                  )}

                  <Icon className={`w-5 h-5 ${isActive ? 'text-[var(--d2-primary-light)]' : folder.color || ''}`} />

                  <span className="flex-1 text-left font-medium text-sm">
                    {folder.label}
                  </span>

                  {unreadCount > 0 && folder.id !== 'drafts' && (
                    <span className={`
                      px-2 py-0.5 rounded-full text-xs font-bold
                      ${isActive
                        ? 'bg-[var(--d2-primary)] text-white'
                        : 'bg-[var(--d2-primary-dim)] text-[var(--d2-primary-light)]'
                      }
                    `}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}

                  {folder.id === 'drafts' && counts.drafts.total > 0 && (
                    <span className="text-xs text-[var(--d2-text-muted)]">
                      {counts.drafts.total}
                    </span>
                  )}
                </motion.button>
              </li>
            );
          })}
        </ul>
      </nav>

        <div className="p-4 border-t border-[var(--d2-border-subtle)]">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--d2-text-muted)]">
            {loadingCounts ? (
              <span className="flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" />
                Loading...
              </span>
            ) : (
              `${counts.inbox.total} total emails`
            )}
            <button onClick={toggle} aria-label={isDark ? 'Light theme' : 'Dark theme'} className="hidden in-[.group\/site]:block p-2 -m-2 hover:text-[var(--d2-text)] transition-colors">
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--d2-text-muted)]">
            {onLock && (
              <button onClick={onLock} className="flex items-center gap-1 hover:text-[var(--d2-text)] transition-colors">
                <Lock className="w-3 h-3" />
                Lock
              </button>
            )}
            {keys && (
              <MyFingerprint
                keys={keys}
                mailbox={userEmail ?? undefined}
                aliases={aliases}
                trigger={(open) => (
                  <button onClick={open} className="flex items-center gap-1 hover:text-[var(--d2-text)] transition-colors">
                    <KeyRound className="w-3 h-3" />
                    Fingerprint
                  </button>
                )}
              />
            )}
            <Link
              href="/dashboard/email"
              className="flex items-center gap-1 hover:text-[var(--d2-text)] transition-colors"
            >
              <Settings className="w-3 h-3" />
              Settings
            </Link>
          </div>
        </div>
      </motion.div>
    </>
  );
}
