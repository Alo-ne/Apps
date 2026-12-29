"use client";

import { motion } from "framer-motion";
import {
  Star,
  Paperclip,
  Clock,
} from "lucide-react";
import type { Email } from "@/lib/webmail/types";
import { formatEmailDate, getDisplayName } from "@/lib/webmail/api";
import AliasPill from "./AliasPill";

interface EmailListItemProps {
  email: Email;
  userEmail: string;
  myAddress?: string;
  isSelected: boolean;
  isActive: boolean;
  onSelect: (id: string, checked: boolean) => void;
  onClick: (email: Email) => void;
  onStar: (id: string) => void;
}

export default function EmailListItem({
  email,
  userEmail,
  myAddress,
  isSelected,
  isActive,
  onSelect,
  onClick,
  onStar,
}: EmailListItemProps) {
  const handleCheckboxClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(email.id, !isSelected);
  };

  const handleStarClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onStar(email.id);
  };

  const previewText = email.problem ? '' : email.body.text?.slice(0, 100) ||
    email.body.html?.replace(/<[^>]*>/g, '').slice(0, 100) ||
    'No preview available';

  return (
    <motion.div
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => onClick(email)}
      className={`
        relative flex items-start gap-3 px-4 py-3 cursor-pointer
        transition-all duration-200 border-b border-[var(--d2-border-subtle)]
        ${isActive
          ? 'bg-[var(--d2-primary-dim)] border-l-2 border-l-[var(--d2-primary)]'
          : 'hover:bg-[var(--d2-surface)] border-l-2 border-l-transparent hover:border-l-[var(--d2-border-accent)]'
        }
        ${!email.isRead ? 'bg-[var(--d2-surface-active)]' : ''}
      `}
    >
      <div
        onClick={handleCheckboxClick}
        className={`
          w-5 h-5 rounded border-2 flex-shrink-0 mt-1
          flex items-center justify-center cursor-pointer
          transition-all duration-200
          ${isSelected
            ? 'bg-[var(--d2-primary)] border-[var(--d2-primary)]'
            : 'border-[var(--d2-border)] hover:border-[var(--d2-border-accent)]'
          }
        `}
      >
        {isSelected && (
          <motion.svg
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="w-3 h-3 text-white"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          </motion.svg>
        )}
      </div>

      <button
        onClick={handleStarClick}
        className={`
          flex-shrink-0 mt-1 p-0.5 rounded transition-colors
          ${email.isStarred
            ? 'text-yellow-400 hover:text-yellow-300'
            : 'text-[var(--d2-text-faint)] hover:text-yellow-400'
          }
        `}
      >
        <Star className={`w-4 h-4 ${email.isStarred ? 'fill-current' : ''}`} />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className={`
            text-sm truncate
            ${!email.isRead ? 'font-semibold text-[var(--d2-text)]' : 'text-[var(--d2-text-secondary)]'}
          `}>
            {email.problem ? "Can't be opened" : email.isSent && email.to[0] ? `To: ${getDisplayName(email.to[0])}` : getDisplayName(email.from)}
          </span>

          <span className="flex items-center gap-1 text-xs text-[var(--d2-text-muted)] flex-shrink-0">
            <Clock className="w-3 h-3" />
            {formatEmailDate(email.date)}
          </span>
        </div>

        <h4 className={`
          text-sm truncate mb-1
          ${!email.isRead ? 'text-[var(--d2-text)] font-medium' : 'text-[var(--d2-text-secondary)]'}
        `}>
          {email.problem ?? (email.subject || '(No subject)')}
        </h4>

        <p className="text-xs text-[var(--d2-text-muted)] truncate">
          {previewText}
        </p>

        {(myAddress || email.attachments.length > 0) && (
          <div className="flex items-center gap-3 mt-1.5">
            {myAddress && <AliasPill address={myAddress} isMailbox={myAddress === userEmail} />}
            {email.attachments.length > 0 && (
              <span className="flex items-center gap-1 flex-shrink-0 text-xs text-[var(--d2-text-muted)]">
                <Paperclip className="w-3 h-3" />
                {email.attachments.length} attachment{email.attachments.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {!email.isRead && (
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-[var(--d2-primary)] rounded-r" />
      )}
    </motion.div>
  );
}
