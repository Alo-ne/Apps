"use client";

import { useState, useRef, useEffect, useCallback, type RefObject } from "react";
import { motion } from "framer-motion";
import {
  X,
  Send,
  Paperclip,
  Trash2,
  ChevronDown,
  Minus,
  Maximize2,
  Minimize2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Delivery, Email } from "@/lib/webmail/types";
import { myAddressOf, sameAddress } from "@/lib/webmail/aliases";
import type { Mailbox } from "@/lib/webmail/api";
import { losesInEditor } from "@/lib/webmail/mime";
import { appendRecipient } from "@/lib/webmail/recipients";
import DeliveryLine from "./DeliveryLine";

export type SaveOpenRef = RefObject<(() => Promise<void>) | null>;

interface ComposeEmailProps {
  mailbox: Mailbox;
  onClose: () => void;
  replyTo?: Email;
  replyAll?: Email;
  forwardFrom?: Email;
  draft?: Email;
  userEmail: string;
  aliases: string[];
  onSent?: () => void;
  onDiscarded?: (id: string) => void;
  sidebarWidth?: number;
  saveOpenRef?: SaveOpenRef;
}

const messageOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

type ComposeMode = 'normal' | 'minimized' | 'maximized';

export default function ComposeEmail({
  mailbox,
  onClose,
  replyTo,
  replyAll,
  forwardFrom,
  draft,
  userEmail,
  aliases,
  onSent,
  onDiscarded,
  sidebarWidth = 256,
  saveOpenRef,
}: ComposeEmailProps) {
  const [to, setTo] = useState<string[]>(draft?.to.map(a => a.address) ?? []);
  const [cc, setCc] = useState<string[]>(draft?.cc?.map(a => a.address) ?? []);
  const [bcc, setBcc] = useState<string[]>(draft?.bcc?.map(a => a.address) ?? []);
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body.text ?? "");
  const [toInput, setToInput] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [showCcBcc, setShowCcBcc] = useState(!!(draft?.cc?.length || draft?.bcc?.length));
  const [mode, setMode] = useState<ComposeMode>(replyTo || replyAll || forwardFrom ? 'maximized' : 'normal');
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const keepsOriginal = !!draft && losesInEditor(draft);
  const draftId = useRef<string | null>(draft && !keepsOriginal ? draft.id : null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [fromAddress, setFromAddress] = useState(() => {
    const answered = replyTo ?? replyAll ?? forwardFrom;
    return draft?.from.address || (answered && myAddressOf(answered, userEmail, aliases)) || userEmail;
  });
  const [showFromDropdown, setShowFromDropdown] = useState(false);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  const toInputRef = useRef<HTMLInputElement>(null);
  const ccInputRef = useRef<HTMLInputElement>(null);
  const bccInputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fromDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (fromDropdownRef.current && !fromDropdownRef.current.contains(e.target as Node)) {
        setShowFromDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    const isMine = (address: string) => [userEmail, ...aliases].some(own => sameAddress(own, address));

    if (replyTo) {
      setTo([replyTo.from.address]);
      setSubject(`Re: ${replyTo.subject}`);
      setBody(`\n\n---\nOn ${new Date(replyTo.date).toLocaleString()}, ${replyTo.from.name || replyTo.from.address} wrote:\n\n${replyTo.body.text || ''}`);
    } else if (replyAll) {
      const recipients = [replyAll.from.address];
      replyAll.to.forEach(t => {
        if (!isMine(t.address) && !recipients.includes(t.address)) {
          recipients.push(t.address);
        }
      });
      setTo(recipients);
      if (replyAll.cc) {
        const filteredCc = replyAll.cc.filter(c => !isMine(c.address)).map(c => c.address);
        if (filteredCc.length > 0) {
          setCc(filteredCc);
          setShowCcBcc(true);
        }
      }
      setSubject(`Re: ${replyAll.subject}`);
      setBody(`\n\n---\nOn ${new Date(replyAll.date).toLocaleString()}, ${replyAll.from.name || replyAll.from.address} wrote:\n\n${replyAll.body.text || ''}`);
    } else if (forwardFrom) {
      setSubject(`Fwd: ${forwardFrom.subject}`);
      setBody(`\n\n---\nForwarded message:\nFrom: ${forwardFrom.from.name || ''} <${forwardFrom.from.address}>\nDate: ${new Date(forwardFrom.date).toLocaleString()}\nSubject: ${forwardFrom.subject}\nTo: ${forwardFrom.to.map(t => t.address).join(', ')}\n\n${forwardFrom.body.text || ''}`);
    }

    setTimeout(() => {
      if (replyTo || replyAll || forwardFrom) {
        if (bodyRef.current) {
          bodyRef.current.focus();
          bodyRef.current.setSelectionRange(0, 0);
          bodyRef.current.scrollTop = 0;
        }
      } else {
        toInputRef.current?.focus();
      }
    }, 100);
  }, [replyTo, replyAll, forwardFrom, userEmail, aliases]);

  const message = {
    from: fromAddress !== userEmail ? fromAddress : undefined,
    to,
    cc: cc.length > 0 ? cc : undefined,
    bcc: bcc.length > 0 ? bcc : undefined,
    subject,
    body: { text: body },
  };
  const contents = JSON.stringify(message);
  const recipients = JSON.stringify([...to, ...cc, ...bcc]);
  const deliveryChecks = useRef(0);

  const checkDelivery = useCallback(async (
    recipientList = recipients,
    sender = fromAddress,
  ): Promise<Delivery | null> => {
    const check = ++deliveryChecks.current;
    const addresses: string[] = JSON.parse(recipientList);
    let found: Delivery | null = null;
    let problem: string | null = null;
    try {
      if (addresses.length) found = await mailbox.checkDelivery?.(sender, addresses) ?? null;
    } catch (err) {
      problem = messageOf(err, "The recipients couldn't be checked, try again");
    }
    if (check === deliveryChecks.current) {
      setDelivery(found);
      setDeliveryError(problem);
    }
    if (problem) throw new Error(problem);
    return found;
  }, [mailbox, fromAddress, recipients]);

  useEffect(() => {
    if (!mailbox.isPrivate) return;
    setDelivery(null);
    const timer = setTimeout(() => checkDelivery().catch(() => {}), 300);
    return () => clearTimeout(timer);
  }, [mailbox, checkDelivery]);

  const acceptChange = async (change: Extract<Delivery, { way: 'ask' }>) => {
    try {
      await mailbox.acceptChange?.(change);
      await checkDelivery();
    } catch (err) {
      toast.error(messageOf(err, 'Something went wrong, try again'));
    }
  };
  const latest = useRef(message);
  const pendingInputs = useRef({ to: toInput, cc: ccInput, bcc: bccInput });
  const savedContents = useRef(draft ? contents : '');
  const isSent = useRef(false);
  const discarding = useRef(false);
  const sendingRef = useRef(false);
  const [discardBusy, setDiscardBusy] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    latest.current = message;
    pendingInputs.current = { to: toInput, cc: ccInput, bcc: bccInput };
  });

  const inTurn = useCallback(<T,>(action: () => Promise<T>): Promise<T> => {
    const turn = queue.current.then(action);
    queue.current = turn.catch(() => {});
    return turn;
  }, []);

  const saveDraft = useCallback(() => inTurn(async () => {
    const next = latest.current;
    const pending = pendingInputs.current;
    const addPending = (list: string[], input: string) => {
      const result = appendRecipient(list, input);
      return result.error ? list : result.list;
    };
    const draftTo = addPending(next.to, pending.to);
    const draftCc = addPending(next.cc ?? [], pending.cc);
    const draftBcc = addPending(next.bcc ?? [], pending.bcc);
    const draftMessage = {
      ...next,
      to: draftTo,
      cc: draftCc.length ? draftCc : undefined,
      bcc: draftBcc.length ? draftBcc : undefined,
    };
    const nextContents = JSON.stringify(draftMessage);
    if (!next.subject && !next.body.text && draftMessage.to.length === 0) return;
    if (isSent.current || discarding.current || nextContents === savedContents.current) return;

    setSaving(true);
    try {
      const saved = await mailbox.saveDraft({ id: draftId.current || undefined, ...draftMessage });
      draftId.current = saved.id || null;
      savedContents.current = nextContents;
      setLastSaved(new Date());
      setSaveFailed(false);
    } catch (err) {
      setSaveFailed(true);
      throw err;
    } finally {
      setSaving(false);
    }
  }), [mailbox, inTurn]);

  useEffect(() => {
    const timer = setInterval(() => saveDraft().catch((err) => console.error('Failed to auto-save draft:', err)), 30000);
    return () => clearInterval(timer);
  }, [saveDraft]);

  useEffect(() => {
    if (!saveOpenRef) return;
    saveOpenRef.current = saveDraft;
    return () => { saveOpenRef.current = null; };
  }, [saveOpenRef, saveDraft]);

  const addRecipient = (
    input: string,
    setInput: (v: string) => void,
    list: string[],
    setList: (v: string[]) => void,
    silent: boolean = false
  ) => {
    const result = appendRecipient(list, input);
    if (result.error === 'invalid') {
      if (!silent) {
        toast.error('Invalid email address (requires @ and domain)');
      }
      return;
    }
    if (result.error === 'duplicate') {
      if (!silent) {
        toast.error('Email already added');
      }
      setInput('');
      return;
    }
    if (!input.trim()) return;
    setList(result.list);
    setInput('');
  };

  const saveAllPendingInputs = () => {
    if (toInput.trim()) {
      addRecipient(toInput, setToInput, to, setTo, true);
    }
    if (ccInput.trim()) {
      addRecipient(ccInput, setCcInput, cc, setCc, true);
    }
    if (bccInput.trim()) {
      addRecipient(bccInput, setBccInput, bcc, setBcc, true);
    }
  };

  const commitPendingInputs = () => {
    const pendingTo = appendRecipient(to, toInput);
    const pendingCc = appendRecipient(cc, ccInput);
    const pendingBcc = appendRecipient(bcc, bccInput);
    const invalid = pendingTo.error === 'invalid' ? 'To'
      : pendingCc.error === 'invalid' ? 'CC'
      : pendingBcc.error === 'invalid' ? 'BCC'
      : null;
    if (invalid) {
      toast.error(`Invalid email address in ${invalid}`);
      return null;
    }
    setTo(pendingTo.list);
    setCc(pendingCc.list);
    setBcc(pendingBcc.list);
    setToInput('');
    setCcInput('');
    setBccInput('');
    return { to: pendingTo.list, cc: pendingCc.list, bcc: pendingBcc.list };
  };

  const removeRecipient = (
    email: string,
    list: string[],
    setList: (v: string[]) => void
  ) => {
    setList(list.filter(e => e !== email));
  };

  const handleRecipientKeyDown = (
    e: React.KeyboardEvent,
    input: string,
    setInput: (v: string) => void,
    list: string[],
    setList: (v: string[]) => void
  ) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addRecipient(input, setInput, list, setList);
    } else if (e.key === 'Backspace' && !input && list.length > 0) {
      setList(list.slice(0, -1));
    }
  };

  const handleSend = async () => {
    if (sendingRef.current || discarding.current) return;
    const next = commitPendingInputs();
    if (!next) return;
    if (next.to.length === 0) {
      toast.error('Please add at least one recipient');
      toInputRef.current?.focus();
      return;
    }

    if (!subject.trim()) {
      toast.error('Please add a subject');
      return;
    }

    const finalMessage = {
      from: fromAddress !== userEmail ? fromAddress : undefined,
      to: next.to,
      cc: next.cc.length ? next.cc : undefined,
      bcc: next.bcc.length ? next.bcc : undefined,
      subject: subject.trim(),
      body: { text: body },
    };
    const allRecipients = JSON.stringify([...next.to, ...next.cc, ...next.bcc]);

    sendingRef.current = true;
    setSending(true);
    try {
      const shown = delivery?.way;
      const now = mailbox.isPrivate ? await checkDelivery(allRecipients, fromAddress) : null;
      if (now && now.way !== 'sealed' && now.way !== shown) throw new Error('Read the note above Send first, then send it again');
      if (now?.way === 'ask') throw new Error(`Something changed for ${now.address}, decide what to do above Send first`);
      const send = async () => {
        const sent = await mailbox.sendEmail({ ...finalMessage, draftId: draftId.current || undefined, delivery: now ?? undefined });
        isSent.current = true;
        return sent;
      };
      const { problem } = await inTurn(send);

      if (problem) toast.error(problem);
      else toast.success('Email sent successfully!');
      onSent?.();
      onClose();
    } catch (err) {
      toast.error(messageOf(err, 'Failed to send email'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleDiscard = async () => {
    if (sendingRef.current || discarding.current) return;
    discarding.current = true;
    setDiscardBusy(true);
    try {
      const deletedId = await inTurn(async () => {
        const id = draftId.current;
        if (!id) return null;
        await mailbox.deleteEmails([id], 'drafts');
        return id;
      });
      if (deletedId) onDiscarded?.(deletedId);
      onClose();
    } catch (err) {
      discarding.current = false;
      toast.error(messageOf(err, "Couldn't discard the draft"));
    } finally {
      setDiscardBusy(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleSend();
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [contents, delivery, toInput, ccInput, bccInput]);

  if (mode === 'minimized') {
    return (
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="fixed bottom-[88px] min-[1100px]:landscape:bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-auto z-50"
      >
        <div
          onClick={() => setMode('normal')}
          className="flex items-center gap-3 px-4 py-3 bg-[var(--d2-card)] border border-[var(--d2-border-accent)] rounded-xl shadow-2xl cursor-pointer hover:bg-[var(--d2-surface-hover)] transition-colors"
        >
          <span className="text-[var(--d2-text)] font-medium truncate flex-1">
            {subject || 'New Message'}
          </span>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMode('maximized');
              }}
              className="p-1 hover:bg-[var(--d2-surface-hover)] rounded transition-colors"
            >
              <Maximize2 className="w-4 h-4 text-[var(--d2-text-secondary)]" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="p-1 hover:bg-[var(--d2-surface-hover)] rounded transition-colors"
            >
              <X className="w-4 h-4 text-[var(--d2-text-secondary)]" />
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  const maximizedLeftOffset = sidebarWidth + 16;
  const containerClasses = mode === 'maximized'
    ? `fixed top-[calc(4rem+8px)] left-2 right-2 bottom-[88px] md:top-[calc(4rem+16px)] md:right-4 min-[1100px]:landscape:bottom-4 z-50`
    : 'fixed top-[calc(4rem+8px)] left-2 right-2 bottom-[88px] md:top-auto md:left-auto md:right-4 md:w-[600px] md:max-h-[min(600px,calc(100dvh-10rem))] min-[1100px]:landscape:bottom-4 z-50';

  const containerStyle = mode === 'maximized'
    ? { left: `${maximizedLeftOffset}px` }
    : undefined;

  return (
    <>
      {mode === 'maximized' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
          onClick={() => setMode('normal')}
        />
      )}

      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className={containerClasses}
        style={containerStyle}
      >
        <div className="h-full flex flex-col bg-[var(--d2-card)] border border-[var(--d2-border-accent)] rounded-xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 bg-[var(--d2-primary-dim)] border-b border-[var(--d2-border-subtle)]">
            <span className="font-semibold text-[var(--d2-text)]">
              {replyTo ? 'Reply' : replyAll ? 'Reply All' : forwardFrom ? 'Forward' : 'New Message'}
            </span>
            <div className="flex items-center gap-1">
              {saveFailed && !saving && (
                <span role="alert" className="text-xs text-red-400 mr-2">Not saved, trying again soon</span>
              )}
              {lastSaved && (
                <span className="text-xs text-[var(--d2-text-muted)] mr-2 hidden sm:inline">
                  {saving ? 'Saving...' : `Saved ${lastSaved.toLocaleTimeString()}`}
                </span>
              )}
              <button
                onClick={() => setMode('minimized')}
                className="hidden md:block p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setMode(mode === 'maximized' ? 'normal' : 'maximized')}
                className="hidden md:block p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              >
                {mode === 'maximized' ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4">
            {keepsOriginal && (
              <p className="py-2 text-xs text-[var(--d2-text-secondary)] border-b border-[var(--d2-border-subtle)]">
                Attachments and formatting can&apos;t be edited here. Your changes are saved as a new draft and the original stays.
              </p>
            )}
            {aliases.length > 0 && (
              <div className="flex items-center gap-2 py-2 border-b border-[var(--d2-border-subtle)] relative" ref={fromDropdownRef}>
                <span className="text-sm text-[var(--d2-text-muted)] w-12 flex-shrink-0">From:</span>
                <button
                  type="button"
                  onClick={() => setShowFromDropdown(!showFromDropdown)}
                  className="flex items-center gap-1.5 px-2 py-0.5 bg-[var(--d2-primary-dim)] rounded text-sm text-[var(--d2-text)] hover:bg-[var(--d2-surface-active)] transition-colors"
                >
                  <span className="truncate max-w-[300px]">{fromAddress}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--d2-text-secondary)] flex-shrink-0" />
                </button>
                {showFromDropdown && (
                  <div className="absolute top-full left-12 mt-1 bg-[var(--d2-bg-elevated)] border border-[var(--d2-border-accent)] rounded-lg shadow-xl z-50 min-w-[250px] max-h-[200px] overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => { setFromAddress(userEmail); setShowFromDropdown(false); }}
                      className={`w-full text-left px-3 py-2 text-sm hover:bg-[var(--d2-primary-dim)] transition-colors ${fromAddress === userEmail ? 'text-[var(--d2-primary-light)] bg-[var(--d2-primary-dim)]' : 'text-[var(--d2-text)]'}`}
                    >
                      {userEmail}
                    </button>
                    {aliases.map(alias => (
                      <button
                        key={alias}
                        type="button"
                        onClick={() => { setFromAddress(alias); setShowFromDropdown(false); }}
                        className={`w-full text-left px-3 py-2 text-sm hover:bg-[var(--d2-primary-dim)] transition-colors ${fromAddress === alias ? 'text-[var(--d2-primary-light)] bg-[var(--d2-primary-dim)]' : 'text-[var(--d2-text)]'}`}
                      >
                        {alias}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-start gap-2 py-2 border-b border-[var(--d2-border-subtle)]">
              <span className="text-sm text-[var(--d2-text-muted)] w-12 pt-1 flex-shrink-0">To:</span>
              <div className="flex-1 flex flex-wrap gap-1 items-center min-h-[28px]">
                {to.map(email => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--d2-primary-dim)] rounded text-sm text-[var(--d2-text)]"
                  >
                    <span className="truncate max-w-[150px]">{email}</span>
                    <button
                      onClick={() => removeRecipient(email, to, setTo)}
                      className="hover:text-red-400 transition-colors flex-shrink-0"
                      type="button"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  ref={toInputRef}
                  id="compose-to"
                  type="text"
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  onKeyDown={(e) => handleRecipientKeyDown(e, toInput, setToInput, to, setTo)}
                  onFocus={saveAllPendingInputs}
                  placeholder={to.length === 0 ? 'Add recipient...' : ''}
                  className="flex-1 min-w-[100px] bg-transparent text-sm text-[var(--d2-text)] placeholder:text-[var(--d2-text-faint)] focus:outline-none"
                  autoComplete="off"
                />
              </div>
            </div>

            {showCcBcc && (
              <>
                <div className="flex items-start gap-2 py-2 border-b border-[var(--d2-border-subtle)]">
                  <span className="text-sm text-[var(--d2-text-muted)] w-12 pt-1 flex-shrink-0">CC:</span>
                  <div className="flex-1 flex flex-wrap gap-1 items-center min-h-[28px]">
                    {cc.map(email => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--d2-primary-dim)] rounded text-sm text-[var(--d2-text)]"
                      >
                        <span className="truncate max-w-[150px]">{email}</span>
                        <button
                          onClick={() => removeRecipient(email, cc, setCc)}
                          className="hover:text-red-400 transition-colors flex-shrink-0"
                          type="button"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      ref={ccInputRef}
                      id="compose-cc"
                      type="text"
                      value={ccInput}
                      onChange={(e) => setCcInput(e.target.value)}
                      onKeyDown={(e) => handleRecipientKeyDown(e, ccInput, setCcInput, cc, setCc)}
                      onFocus={saveAllPendingInputs}
                      placeholder={cc.length === 0 ? 'Add CC...' : ''}
                      className="flex-1 min-w-[100px] bg-transparent text-sm text-[var(--d2-text)] placeholder:text-[var(--d2-text-faint)] focus:outline-none"
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className="flex items-start gap-2 py-2 border-b border-[var(--d2-border-subtle)]">
                  <span className="text-sm text-[var(--d2-text-muted)] w-12 pt-1 flex-shrink-0">BCC:</span>
                  <div className="flex-1 flex flex-wrap gap-1 items-center min-h-[28px]">
                    {bcc.map(email => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--d2-primary-dim)] rounded text-sm text-[var(--d2-text)]"
                      >
                        <span className="truncate max-w-[150px]">{email}</span>
                        <button
                          onClick={() => removeRecipient(email, bcc, setBcc)}
                          className="hover:text-red-400 transition-colors flex-shrink-0"
                          type="button"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      ref={bccInputRef}
                      id="compose-bcc"
                      type="text"
                      value={bccInput}
                      onChange={(e) => setBccInput(e.target.value)}
                      onKeyDown={(e) => handleRecipientKeyDown(e, bccInput, setBccInput, bcc, setBcc)}
                      onFocus={saveAllPendingInputs}
                      placeholder={bcc.length === 0 ? 'Add BCC...' : ''}
                      className="flex-1 min-w-[100px] bg-transparent text-sm text-[var(--d2-text)] placeholder:text-[var(--d2-text-faint)] focus:outline-none"
                      autoComplete="off"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between py-2 border-b border-[var(--d2-border-subtle)]">
              <div className="flex items-center gap-2 flex-1">
                <span className="text-sm text-[var(--d2-text-muted)] w-12">Subject:</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  onFocus={saveAllPendingInputs}
                  placeholder="Subject"
                  className="flex-1 bg-transparent text-sm text-[var(--d2-text)] placeholder:text-[var(--d2-text-faint)] focus:outline-none"
                />
              </div>
              <button
                onClick={() => setShowCcBcc(!showCcBcc)}
                className="text-xs text-[var(--d2-primary-light)] hover:text-[var(--d2-text)] transition-colors"
              >
                {showCcBcc ? 'Hide' : 'CC/BCC'}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-hidden">
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onFocus={saveAllPendingInputs}
              placeholder="Write your message..."
              className="w-full h-full p-4 bg-transparent text-[var(--d2-text)] text-sm placeholder:text-[var(--d2-text-faint)] focus:outline-none resize-none"
            />
          </div>

          {mailbox.isPrivate && <DeliveryLine delivery={delivery} error={deliveryError} userEmail={userEmail} onAccept={acceptChange} />}

          <div className="px-4 py-3 border-t border-[var(--d2-border-subtle)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <motion.button
                onClick={handleSend}
                disabled={sending || discardBusy}
                className="flex items-center gap-2 px-4 py-2 bg-[var(--d2-primary)] text-white rounded-lg font-medium hover:bg-[var(--d2-primary-light)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                {sending ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send
                  </>
                )}
              </motion.button>

              <span className="text-xs text-[var(--d2-text-muted)]">
                ⌘+Enter to send
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                className="p-2 rounded hover:bg-[var(--d2-surface-hover)] text-[var(--d2-text-secondary)] hover:text-[var(--d2-text)] transition-colors"
                title="Attach file (coming soon)"
                disabled
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                onClick={handleDiscard}
                disabled={discardBusy}
                className="p-2 rounded hover:bg-red-500/10 text-[var(--d2-text-secondary)] hover:text-red-400 transition-colors disabled:opacity-50"
                title="Discard"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </>
  );
}
