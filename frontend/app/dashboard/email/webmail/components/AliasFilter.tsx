"use client";

import { useEffect, useRef, useState } from "react";
import { AtSign } from "lucide-react";
import AliasPill from "./AliasPill";

const MAX_SHOWN = 8;

interface AliasFilterProps {
  userEmail: string;
  aliases: string[];
  address: string | null;
  onChange: (address: string) => void;
}

export default function AliasFilter({ userEmail, aliases, address, onChange }: AliasFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, [isOpen]);

  const term = typed.trim().toLowerCase();
  const found = term ? [userEmail, ...aliases].filter((own) => own.toLowerCase().includes(term)) : [];

  const toggle = () => {
    setTyped("");
    setIsOpen(!isOpen);
  };
  const pick = (own: string) => {
    onChange(own);
    setIsOpen(false);
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setIsOpen(false);
  };

  return (
    <div ref={boxRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        aria-label="Filter by alias"
        title="Filter by alias"
        className={`h-full px-2.5 rounded-xl border transition-colors ${isOpen || address
          ? 'bg-[var(--d2-primary-dim)] border-[var(--d2-border-accent)] text-[var(--d2-primary-light)]'
          : 'bg-[var(--d2-input)] border-[var(--d2-input-border)] text-[var(--d2-text-muted)] hover:text-[var(--d2-text)]'
        }`}
      >
        <AtSign className="w-4 h-4" />
      </button>

      {isOpen && (
        <div className="absolute inset-x-0 top-full mt-2 z-40 p-2 rounded-xl bg-[var(--d2-bg-elevated)] border border-[var(--d2-border)] shadow-xl">
          <input
            autoFocus
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && found[0]) pick(found[0]); }}
            placeholder="Type an alias"
            aria-label="Type an alias"
            autoComplete="off"
            spellCheck={false}
            className="w-full px-3 py-2 rounded-lg bg-[var(--d2-input)] border border-[var(--d2-input-border)] text-[var(--d2-text)] text-sm placeholder:text-[var(--d2-text-muted)] focus:outline-none focus:border-[var(--d2-border-accent)] transition-colors"
          />
          {found.slice(0, MAX_SHOWN).map((own, i) => (
            <button
              key={own}
              type="button"
              onClick={() => pick(own)}
              className={`mt-1 w-full flex px-2 py-1.5 rounded-lg text-left hover:bg-[var(--d2-surface-hover)] focus-visible:bg-[var(--d2-surface-hover)] focus:outline-none transition-colors ${i === 0 ? 'bg-[var(--d2-surface)]' : ''}`}
            >
              <AliasPill address={own} isMailbox={own === userEmail} />
            </button>
          ))}
          {term && (found.length === 0 || found.length > MAX_SHOWN) && (
            <p className="px-2 pt-2 pb-1 text-xs text-[var(--d2-text-muted)]">
              {found.length ? `${found.length - MAX_SHOWN} more, keep typing` : 'None of your aliases match'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
