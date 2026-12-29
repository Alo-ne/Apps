"use client";

import { useRef } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Star,
  Paperclip,
  Clock,
} from "lucide-react";
import type { Email } from "@/lib/webmail/types";
import { formatEmailDate, getDisplayName } from "@/lib/webmail/api";
import AliasPill from "./AliasPill";

const HOLD_MS = 400;

interface EmailListItemProps {
  email: Email;
  userEmail: string;
  myAddress?: string;
  isSelected: boolean;
  isSelecting: boolean;
  isActive: boolean;
  onHold: (id: string) => void;
  onSelect: (id: string, checked: boolean) => void;
  onClick: (email: Email) => void;
  onStar: (id: string) => void;
}

export default function EmailListItem({
  email,
  userEmail,
  myAddress,
  isSelected,
  isSelecting,
  isActive,
  onHold,
  onSelect,
  onClick,
  onStar,
}: EmailListItemProps) {
  const holdTimer = useRef<number>(undefined);

  const startHold = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    holdTimer.current = window.setTimeout(() => onHold(email.id), HOLD_MS);
  };
  const endHold = () => clearTimeout(holdTimer.current);

  const handleClick = () => {
    if (isSelecting) onSelect(email.id, !isSelected);
    else onClick(email);
  };

  const handleStarClick = (e: React.MouseEvent) => {
    if (isSelecting) return;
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
      onPointerDown={startHold}
      onPointerUp={endHold}
      onPointerLeave={endHold}
      onClick={handleClick}
      className={`
        relative flex items-start gap-3 px-4 py-3 cursor-pointer select-none
        transition-all duration-200 border-b border-[var(--d2-border-subtle)]
        ${isActive
          ? 'bg-[var(--d2-primary-dim)] border-l-2 border-l-[var(--d2-primary)]'
          : 'hover:bg-[var(--d2-surface)] border-l-2 border-l-transparent hover:border-l-[var(--d2-border-accent)]'
        }
        ${!email.isRead ? 'bg-[var(--d2-surface-active)]' : ''}
      `}
    >
      <button
        onClick={handleStarClick}
        className={`
          flex-shrink-0 -mx-2.5 -mb-2.5 -mt-1 p-2.5 transition-colors
          ${email.isStarred
            ? 'text-yellow-400 hover:text-yellow-300'
            : 'text-[var(--d2-text-faint)] hover:text-yellow-400'
          }
        `}
      >
        {isSelected ? (
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--d2-primary)] text-white">
            <Check className="w-4 h-4" strokeWidth={3} />
          </span>
        ) : (
          <Star className={`w-6 h-6 ${email.isStarred ? 'fill-current' : ''}`} />
        )}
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
