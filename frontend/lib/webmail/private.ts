import { API_ROOT } from '../config';
import { deriveSecret } from '../accountKeys';
import { fromBase64, toBase64 } from '../crypto';
import { openMessage, openSignedMessage, sealForAll, sealMail, SealedMailError, type MailSummary, type OpenedMessage, type SealedFor } from '../mailSeal';
import { registerEmailUser } from '../email';
import { createSummaryOpener } from '../mailSummaries';
import { getAccessToken, isTwoFactorNeeded, proveAccountPassword, tokenUser, unlockPasswords, verifyTwoFactor } from '../user';
import { loadUserKeys, type UserKeys } from '../userKeys';
import {
  archiveEmails, deleteEmails, getFolderCounts, markAsRead, markAsUnread, openPrivateSession, requestPrivateSession, sendEmail,
  starEmails, trashEmails, unstarEmails, WebmailError, webmailRequest, type Mailbox,
} from './api';
import { mailboxSenderOf, openAliasKeys, signAddressKeys } from './aliasKeys';
import { isAbout, sameAddress, withoutPlusTag } from './aliases';
import { hashOfKey, openContacts } from './contacts';
import { addressesOf, asEmailAddress, attachmentSize, buildDraft, parseMail, summarize, withOwnImages } from './mime';
import type { Delivery, Email, EmailFolder, SenderCheck, SendEmailRequest } from './types';
import type { Email as ParsedMail } from 'postal-mime';

type Bytes = Uint8Array<ArrayBuffer>;

const MAIL_LOGIN_INFO = 'alo.ne mail login v1';
const MAILS_PER_PAGE = 25;
const MOVES_AT_ONCE = 4;
const FAILURES_BEFORE_SERVER_CHECK = 5;
const MAX_PASSES = 10;

class NotFinishedError extends Error {}

export type PrivateState = { state: 'off' | 'moving' | 'on'; publicKey: string | null };

type ListedMail = { id: string; isRead: boolean; isStarred: boolean; receivedAt: string; size: number; sealed: boolean; direct?: boolean; summary: string | null };
type SealedRecipient = SealedFor & { envelope?: string };
type SealedList = { emails: ListedMail[]; total: number; page: number; limit: number; hasMore: boolean };

async function accountRequest<T>(method: string, path = '', body?: object): Promise<T> {
  const response = await fetch(`${API_ROOT}/email/private${path}`, {
    method,
    headers: { Authorization: `Bearer ${getAccessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (response.status === 409 && path === '/finish') throw new NotFinishedError('Not finished yet, some mail still has to be encrypted. Continue to do the rest');
  if (!response.ok) throw new Error(data?.error || 'Something went wrong, try again');
  return data;
}

export const getPrivateState = () => accountRequest<PrivateState>('GET');
export const mailLoginOf = async (keys: UserKeys) => toBase64(await deriveSecret(keys.aliasRoot, MAIL_LOGIN_INFO));

export async function startPrivateMailbox(keys: UserKeys, address: string, proof: string, mailPassword: string, totpCode = '') {
  const { publicKey } = await mailboxSenderOf(keys, address);
  const signature = await signAddressKeys(keys, [{ address, publicKey }]);
  return accountRequest('POST', '', { proof, mailPassword, mailLogin: await mailLoginOf(keys), totpCode, mailboxKey: toBase64(publicKey), signature });
}
const finishPrivateMailbox = async (keys: UserKeys) => accountRequest('POST', '/finish', { mailLogin: await mailLoginOf(keys) });

export async function checkPublicKey(keys: UserKeys, address: string, { publicKey }: PrivateState): Promise<void> {
  if (publicKey !== toBase64((await mailboxSenderOf(keys, address)).publicKey)) {
    throw new Error("The mail server has a different key for you than this browser does. Don't send anything private, and contact support");
  }
}

export const startPrivateSession = (keys: UserKeys, signal?: AbortSignal, mailPassword?: string) => openPrivateSession(
  async (proof) => requestPrivateSession({ mailLogin: await mailLoginOf(keys), mailPassword }, proof), signal,
);

// Without these our server can read mail to a new alias. False when the keys are locked
export async function saveAliasKeys(): Promise<'done' | 'locked' | 'code'> {
  if ((await getPrivateState()).state !== 'on') return 'done';
  const user = tokenUser();
  const keys = user && await loadUserKeys(user.id).catch(() => null);
  if (!keys) return 'locked';
  if (await isTwoFactorNeeded('email')) return 'code';
  const endSession = await startPrivateSession(keys);
  await openAliasKeys(keys).publishAll(() => {}).finally(endSession);
  return 'done';
}

const getSealedPage = async (folder: string, page: number): Promise<SealedList> =>
  (await webmailRequest(`/webmail/sealed?${new URLSearchParams({ folder, page: String(page), limit: String(MAILS_PER_PAGE) })}`)).json();

const getBytes = async (path: string, folder: string): Promise<Bytes> =>
  new Uint8Array(await (await webmailRequest(`${path}?${new URLSearchParams({ folder })}`)).arrayBuffer());

async function getRecipientKeys(addresses: string[]): Promise<Record<string, string | null>> {
  const response = await webmailRequest('/webmail/recipients', { method: 'POST', body: JSON.stringify({ addresses }) });
  return (await response.json()).keys;
}

const getMessagePart = (id: string, folder: string) => getBytes(`/webmail/sealed/${id}`, folder);
const getRaw = (id: string, folder: string) => getBytes(`/webmail/email/${id}/raw`, folder);

type SaveOptions = { folder: string; date: Date; replaces?: string; read?: boolean; starred?: boolean };

async function save(mail: Bytes, { folder, date, replaces, read, starred }: SaveOptions): Promise<string> {
  const params = new URLSearchParams({
    folder, date: date.toISOString(), read: String(!!read), starred: String(!!starred), draft: String(folder === 'drafts'), ...replaces && { replaces },
  });
  const response = await webmailRequest(`/webmail/sealed?${params}`, { method: 'POST', headers: { 'Content-Type': 'message/rfc822' }, body: mail });
  return String((await response.json()).id);
}

const optionsOf = ({ id, isRead, isStarred, receivedAt }: ListedMail, folder: string): SaveOptions => (
  { folder, replaces: id, read: isRead, starred: isStarred, date: new Date(receivedAt) }
);

async function sealStored(keys: UserKeys, address: string, mail: ListedMail, folder: string): Promise<{ id: string; summary: MailSummary; summaryPart: Bytes }> {
  const raw = await getRaw(mail.id, folder);
  const summary = await summarize(raw);
  const sealed = await sealMail((await mailboxSenderOf(keys, address)).publicKey, address, raw, summary, new Date(mail.receivedAt));
  const id = await save(sealed.mail, optionsOf(mail, folder)).catch((error) => { throw isStatus(error, 413) ? new TooBigError(summary.subject) : error; });
  return { id, summary, summaryPart: sealed.summaryPart };
}

class TooBigError extends Error {
  constructor(readonly subject: string) {
    super('This email is too big to encrypt');
  }
}

const isStatus = (error: unknown, status: number) => error instanceof WebmailError && error.status === status;
const isMailboxFull = (error: unknown) => isStatus(error, 507);

export type MoveProgress = { done: number; total: number };
export type BigMail = { key: string; subject: string; size: number; open: () => Promise<Bytes>; remove: () => Promise<void> };
export type MoveOptions = {
  keys: UserKeys;
  address: string;
  signal: AbortSignal;
  onProgress: (progress: MoveProgress) => void;
};

function createMover({ signal, onProgress }: MoveOptions, total: number) {
  const failed = { count: 0, inARow: 0 };
  let done = 0;
  onProgress({ done, total });

  return {
    failed,
    async twice<T>(action: () => Promise<T>): Promise<T> {
      try {
        return await action();
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof SealedMailError || error instanceof TooBigError || isStatus(error, 422) || isMailboxFull(error)) throw error;
        return action();
      }
    },
    async moveOne(move: (() => Promise<unknown>) | null, isKept: (error: unknown) => boolean = () => false): Promise<void> {
      signal.throwIfAborted();
      try {
        await move?.();
        failed.inARow = 0;
      } catch (error) {
        signal.throwIfAborted();
        if (isMailboxFull(error)) throw error;
        if (!isKept(error)) {
          failed.count++;
          if (++failed.inARow % FAILURES_BEFORE_SERVER_CHECK === 0) await getFolderCounts();
        }
      }
      onProgress({ done: Math.min(++done, total), total });
    },
  };
}

const totalOf = (folders: { total: number }[]) => folders.reduce((sum, { total }) => sum + total, 0);
const countOf = (count: number) => `${count} email${count > 1 ? 's' : ''}`;

export async function encryptAllMail(options: MoveOptions & { onTooBig: (mails: BigMail[]) => Promise<void> }): Promise<void> {
  const { keys, address, signal, onTooBig } = options;
  await openAliasKeys(keys).publishAll(() => signal.throwIfAborted()).catch((error) => {
    signal.throwIfAborted();
    console.error('Could not save the keys of your aliases', error);
  });
  for (let pass = 1; ; pass++) {
    const folders = await getFolderCounts();
    const { failed, moveOne, twice } = createMover(options, totalOf(folders));
    const tooBig: BigMail[] = [];
    let found = 0;
    for (const { folder } of folders) {
      for (let page = 1, hasMore = true; hasMore; page++) {
        signal.throwIfAborted();
        const list = await getSealedPage(folder, page);
        const waiting = [...list.emails];
        await Promise.all(Array.from({ length: MOVES_AT_ONCE }, async () => {
          for (let mail = waiting.shift(); mail; mail = waiting.shift()) {
            const next = mail;
            if (!next.sealed) found++;
            await moveOne(next.sealed ? null : () => twice(() => sealStored(keys, address, next, folder)), (error) => {
              if (!(error instanceof TooBigError)) return false;
              tooBig.push({
                key: `${folder}/${next.id}`,
                subject: error.subject,
                size: next.size,
                open: () => getRaw(next.id, folder),
                remove: () => deleteEmails([next.id], folder),
              });
              return true;
            });
          }
        }));
        hasMore = list.hasMore;
      }
    }
    if (failed.count) throw new Error(`${countOf(failed.count)} couldn't be encrypted yet, the rest is done. Continue to try again`);
    signal.throwIfAborted();
    if (tooBig.length) await onTooBig(tooBig);
    if (found && pass < MAX_PASSES) continue;
    try {
      await finishPrivateMailbox(keys);
      return;
    } catch (error) {
      if (!(error instanceof NotFinishedError) || pass >= MAX_PASSES) throw error;
    }
  }
}

// The first mail password is their mail login, so a mailbox left half done can continue without asking for one
export async function createPrivateMailbox(username: string, password: string, totpCode: string): Promise<void> {
  const address = `${username}@alo.ne`;
  const keys = await unlockPasswords(password);
  const mailLogin = await mailLoginOf(keys);
  const proof = await proveAccountPassword(password);
  if (totpCode) await verifyTwoFactor(totpCode);

  const { error } = await registerEmailUser(username, mailLogin);
  if (error) throw new Error(error);
  await startPrivateMailbox(keys, address, proof, mailLogin, totpCode);
  await checkPublicKey(keys, address, await getPrivateState());

  const { signal } = new AbortController();
  const endSession = await startPrivateSession(keys, signal, mailLogin);
  await encryptAllMail({ keys, address, signal, onProgress: () => {}, onTooBig: async () => {} }).finally(endSession);
}

type Entry = { email: Email; summaryPart: Bytes; isDirect?: boolean; text?: string };
type Folder = { entries: Map<string, Entry>; total: number; hasMore: boolean; searching: boolean };

const blankEmail = ({ id, isRead, isStarred, receivedAt }: ListedMail, folder: EmailFolder): Email => ({
  id,
  messageId: '',
  subject: '',
  from: { address: '' },
  to: [],
  date: receivedAt,
  body: {},
  attachments: [],
  isRead,
  isStarred,
  isTrashed: folder === 'trash',
  isDraft: folder === 'drafts',
  isSent: folder === 'sent',
  folder,
});

const fromSummary = (listed: ListedMail, folder: EmailFolder, summary: MailSummary): Email => ({
  ...blankEmail(listed, folder),
  messageId: summary.messageId,
  subject: summary.subject,
  from: asEmailAddress(summary.from),
  to: summary.to.map(asEmailAddress),
  cc: summary.cc.map(asEmailAddress),
  date: Number.isNaN(Date.parse(summary.date)) ? listed.receivedAt : summary.date,
  body: { text: summary.preview },
  attachments: summary.attachments.map((attachment, i) => ({ id: String(i), ...attachment })),
  inReplyTo: summary.inReplyTo,
  originalTo: summary.originalTo,
});

const fromParsed = (email: Email, mail: ParsedMail): Email => ({
  ...email,
  isLoaded: true,
  from: addressesOf(mail.from).map(asEmailAddress)[0] ?? email.from,
  to: addressesOf(mail.to).map(asEmailAddress),
  cc: addressesOf(mail.cc).map(asEmailAddress),
  bcc: addressesOf(mail.bcc).map(asEmailAddress),
  subject: mail.subject ?? '',
  body: { text: mail.text, html: withOwnImages(mail) },
  attachments: mail.attachments.map(({ filename, mimeType, content, contentId }, i) => (
    { id: String(i), filename: filename || 'attachment', contentType: mimeType, size: attachmentSize(content), contentId }
  )),
  references: mail.references?.split(/\s+/),
});

const matches = ({ email, text }: Entry, search: string) => [
  email.subject, email.body.text, text, ...[email.from, ...email.to, ...email.cc ?? []].flatMap(({ name, address }) => [name, address]),
  ...email.attachments.map(({ filename }) => filename),
].some((value) => value?.toLowerCase().includes(search));

const bareAddress = (listed: string) => (listed.match(/<([^<>]+)>\s*$/)?.[1] ?? listed).trim().toLowerCase();

export type PrivateMailbox = Mailbox & { publishAliasKeys: () => Promise<void>; close: () => void };

export function openPrivateMailbox(keys: UserKeys, address: string): PrivateMailbox {
  const opener = createSummaryOpener(keys, address);
  const contacts = openContacts(keys);
  const aliasKeys = openAliasKeys(keys);
  const currentKeys = new Map<string, Promise<string | null>>();
  const ownAddress = address.toLowerCase();
  const folders = new Map<string, Folder>();
  let opened: { id: string; folder: string; raw: Bytes; mail: ParsedMail; sender?: SenderCheck; senderKey?: Bytes } | null = null;
  let closed = false;
  let listRequests = 0;

  const requireOpen = () => { if (closed) throw new Error('Webmail is locked'); };

  const mailbox = mailboxSenderOf(keys, ownAddress);
  const ownKeyOf = async (listed: string) => listed === ownAddress ? (await mailbox).publicKey : aliasKeys.ownKey(listed);

  function currentKeyOf(contact: string): Promise<string | null> {
    const current = currentKeys.get(contact) ?? getRecipientKeys([contact]).then((found) => found[contact], (error) => {
      currentKeys.delete(contact);
      throw error;
    });
    currentKeys.set(contact, current);
    return current;
  }

  async function entriesOf(listed: ListedMail[], folder: EmailFolder): Promise<Entry[]> {
    const sealed = listed.filter((mail) => mail.sealed && mail.summary);
    const parts = sealed.map(({ summary }) => fromBase64(summary!));
    const summaries = await opener.open(parts);
    const byId = new Map(sealed.map(({ id }, i) => [id, { summaryPart: parts[i], ...summaries[i] }]));

    const entries: Entry[] = [];
    for (const mail of listed) {
      requireOpen();
      const found = byId.get(mail.id);
      if (found?.summary) {
        entries.push({ email: fromSummary(mail, folder, found.summary), summaryPart: found.summaryPart, isDirect: mail.direct });
      } else if (mail.sealed) {
        entries.push({ email: { ...blankEmail(mail, folder), problem: found?.problem ?? 'Part of this email is missing' }, summaryPart: new Uint8Array() });
      } else {
        entries.push(await sealLeftover(mail, folder));
      }
    }
    return entries;
  }

  async function sealLeftover(mail: ListedMail, folder: EmailFolder): Promise<Entry> {
    try {
      const { id, summary, summaryPart } = await sealStored(keys, address, mail, folder);
      return { email: fromSummary({ ...mail, id }, folder, summary), summaryPart };
    } catch (error) {
      console.error('Could not encrypt an email', error);
      return { email: { ...blankEmail(mail, folder), problem: "This email isn't encrypted yet, refresh to try again" }, summaryPart: new Uint8Array() };
    }
  }

  async function loadNext(state: Folder, folder: EmailFolder): Promise<Entry[]> {
    for (let page = Math.floor(state.entries.size / MAILS_PER_PAGE) + 1; ; page++) {
      const list = await getSealedPage(folder, page);
      const fresh = await entriesOf(list.emails.filter(({ id }) => !state.entries.has(id)), folder);
      requireOpen();
      fresh.forEach((entry) => state.entries.set(entry.email.id, entry));
      state.total = list.total;
      state.hasMore = list.hasMore;
      if (fresh.length || !list.hasMore) return fresh;
    }
  }

  const find = (id: string, folder: string): Entry => {
    requireOpen();
    const entry = folders.get(folder)?.entries.get(id);
    if (!entry) throw new Error('Refresh the list and open this email again');
    return entry;
  };

  // Anyone can encrypt for a public key so only the signature shows who wrote it
  async function checkSender({ signedBy, alias = address }: OpenedMessage, mail: ParsedMail, isDirect = false): Promise<SenderCheck | undefined> {
    if (!signedBy) return isDirect ? 'unsigned' : undefined;
    const from = addressesOf(mail.from)[0]?.address.toLowerCase();
    if (!signedBy.isValid || !from) return 'invalid';
    try {
      const hash = await hashOfKey(signedBy.publicKey);
      const ownKey = await ownKeyOf(from);
      const known = ownKey ? await hashOfKey(ownKey) : await contacts.hashOf(from);
      if (known && known !== hash) return 'otherKey';
      if (!ownKey) {
        // Whoever sold an alias can still sign with its old key
        const current = await currentKeyOf(from);
        if (!current) return 'unknown';
        if (current !== toBase64(signedBy.publicKey)) return 'otherKey';
        if (!known) {
          // The key came from our server so only comparing fingerprints proves it's theirs
          await contacts.remember([{ address: from, publicKey: signedBy.publicKey }]);
          return 'firstKey';
        }
      }
    } catch (error) {
      console.error('Could not check who sent an email', error);
      return 'unchecked';
    }
    const isListed = [...addressesOf(mail.to), ...addressesOf(mail.cc)].some((listed) => sameAddress(listed.address, alias));
    return isListed ? 'verified' : 'passedOn';
  }

  async function open(id: string, folder: string) {
    if (opened?.id === id && opened.folder === folder) return opened;
    const entry = find(id, folder);
    const messagePart = await getMessagePart(id, folder);
    const message = await openSignedMessage(keys, address, entry.summaryPart, messagePart);
    const { raw } = message;
    const mail = await parseMail(raw).catch(() => { throw new SealedMailError("This email's contents can't be read, download it to see it as it arrived"); });
    const sender = await checkSender(message, mail, entry.isDirect);
    requireOpen();
    entry.text = mail.text;
    opened = { id, folder, raw, mail, sender, senderKey: message.signedBy?.publicKey };
    return opened;
  }

  const forget = (id: string, folder: string) => {
    const state = folders.get(folder);
    if (state?.entries.delete(id)) state.total--;
    if (opened?.id === id && opened.folder === folder) opened = null;
  };

  const changing = (action: (ids: string[], folder?: string) => Promise<void>, change: Partial<Email>) =>
    async (ids: string[], folder = 'inbox') => {
      await action(ids, folder);
      ids.forEach((id) => {
        const entry = folders.get(folder)?.entries.get(id);
        if (entry) entry.email = { ...entry.email, ...change };
      });
    };

  const removing = (action: (ids: string[], folder?: string) => Promise<void>) =>
    async (ids: string[], folder = 'inbox') => {
      await action(ids, folder);
      ids.forEach((id) => forget(id, folder));
    };

  const saveSealed = async (raw: Bytes, options: Omit<SaveOptions, 'date'>) => {
    requireOpen();
    const date = new Date();
    const { mail } = await sealMail((await mailbox).publicKey, address, raw, await summarize(raw), date);
    return save(mail, { ...options, date });
  };

  async function rememberOthers(recipients: SealedFor[]) {
    const isOwn = await Promise.all(recipients.map((recipient) => ownKeyOf(recipient.address)));
    await contacts.remember(recipients.filter((_, i) => !isOwn[i]));
  }

  async function sendSealed(request: SendEmailRequest, recipients: Extract<Delivery, { way: 'sealed' }>['recipients']) {
    const from = request.from?.toLowerCase() || ownAddress;
    // Signing with the account's key would show whose address it is
    const sender = from === ownAddress ? await mailbox : await aliasKeys.senderFor(from);
    if (!sender) throw new Error("You can't send encrypted mail from this alias, check the recipients and send it again");
    const date = new Date();
    const messageId = `<${crypto.randomUUID()}${from.slice(from.lastIndexOf('@'))}>`;
    const raw = buildDraft({ ...request, from, bcc: undefined }, from, date, messageId);
    const { summaryParts, messagePart } = await sealForAll(recipients, raw, await summarize(raw), sender);
    const body = {
      from: from === ownAddress ? undefined : from,
      recipients: await Promise.all(recipients.map(async (recipient, i) => (
        { address: recipient.envelope ?? recipient.address, summary: toBase64(summaryParts[i]), keyHash: await hashOfKey(recipient.publicKey) }
      ))),
      message: toBase64(messagePart),
    };
    const response = await webmailRequest('/webmail/send-sealed', { method: 'POST', body: JSON.stringify(body) });
    const { message }: { message: string } = await response.json();
    await rememberOthers(recipients).catch((error) => console.error('Could not remember the keys of your contacts', error));
    return { message, raw: toBase64(buildDraft({ ...request, from }, from, date, messageId)) };
  }

  return {
    isPrivate: true,

    async getEmails({ folder = 'inbox', page = 1, search, address: alias, refresh } = {}) {
      requireOpen();
      const request = ++listRequests;
      const term = search?.trim().toLowerCase();
      const isFiltered = !!term || !!alias;
      const known = refresh ? undefined : folders.get(folder);
      const leavingSearch = !isFiltered && page === 1 && known?.searching;
      const state: Folder = known && (isFiltered || page > 1 || leavingSearch)
        ? known
        : { entries: new Map(), total: 0, hasMore: false, searching: false };
      folders.set(folder, state);
      state.searching = isFiltered;

      const isNew = !state.entries.size || page > 1;
      const fresh = isNew && !leavingSearch ? await loadNext(state, folder) : [];
      const fits = (entry: Entry) => (!term || matches(entry, term)) && (!alias || isAbout(entry.email, alias));
      let shown = (page > 1 ? fresh : [...state.entries.values()]).filter(fits);
      while (alias && !shown.length && state.hasMore && request === listRequests) {
        shown = (await loadNext(state, folder)).filter(fits);
      }
      return { emails: shown.map(({ email }) => email), total: state.total, page, limit: MAILS_PER_PAGE, hasMore: state.hasMore };
    },

    async getEmail(id, folder = 'inbox') {
      const { email } = find(id, folder);
      if (email.problem) return email;
      const { mail, sender, senderKey } = await open(id, folder);
      return { ...fromParsed(email, mail), sender, senderKey };
    },

    async downloadAttachment(id, attachmentId, folder = 'inbox') {
      const attachment = (await open(id, folder)).mail.attachments[Number(attachmentId)];
      if (!attachment) throw new Error('Attachment not found');
      return new Blob([attachment.content as BlobPart], { type: 'application/octet-stream' });
    },

    async getEmailRaw(id, folder = 'inbox') {
      if (opened?.id === id && opened.folder === folder) return opened.raw;
      return openMessage(keys, address, find(id, folder).summaryPart, await getMessagePart(id, folder));
    },

    async checkDelivery(from, addresses) {
      requireOpen();
      const bare = [...new Set(addresses.map(bareAddress))];
      // The tag stays in the email so only the recipient sees it
      const mailboxes = [...new Set(bare.map(withoutPlusTag))];
      const publicKeys = await getRecipientKeys(mailboxes);
      const keys = new Map<string, Bytes>();
      for (const recipient of mailboxes) {
        const publicKey = publicKeys[recipient] ? fromBase64(publicKeys[recipient]) : undefined;
        const ownKey = await ownKeyOf(recipient);
        const known = ownKey ? await hashOfKey(ownKey) : await contacts.hashOf(recipient);
        if (known && (!publicKey || await hashOfKey(publicKey) !== known)) return { way: 'ask', address: recipient, newKey: publicKey };
        if (publicKey) keys.set(recipient, publicKey);
      }
      if (keys.size < mailboxes.length) return { way: 'readable', because: 'notPrivate', addresses: bare.filter((recipient) => !publicKeys[withoutPlusTag(recipient)]) };
      const sender = from.toLowerCase();
      if (sender !== ownAddress && !await aliasKeys.senderFor(sender)) return { way: 'readable', because: 'alias', addresses: bare };
      const recipients: SealedRecipient[] = bare.map((address) => {
        const mailbox = withoutPlusTag(address);
        return { address: mailbox, publicKey: keys.get(mailbox)!, ...(address !== mailbox && { envelope: address }) };
      });
      return { way: 'sealed', recipients };
    },

    publishAliasKeys: () => aliasKeys.publishAll(requireOpen),

    acceptChange: ({ address: contact, newKey }) => newKey ? contacts.remember([{ address: contact, publicKey: newKey }]) : contacts.forget(contact),

    async sendEmail({ draftId, delivery, ...request }) {
      requireOpen();
      const { message, raw } = delivery?.way === 'sealed'
        ? await sendSealed(request, delivery.recipients)
        : await sendEmail(request) as { message: string; raw?: string };
      let problem: string | undefined;
      if (!raw) {
        problem = "Your email was sent, but the copy for your Sent folder couldn't be saved";
      } else {
        try {
          await saveSealed(fromBase64(raw), { folder: 'sent', read: true });
        } catch (error) {
          console.error('Could not save the sent copy', error);
          problem = "Your email was sent, but the copy for your Sent folder couldn't be saved";
        }
      }
      if (draftId) await deleteEmails([draftId], 'drafts').then(() => forget(draftId, 'drafts')).catch(() => {});
      return problem ? { message, problem } : { message };
    },

    async saveDraft({ id: draftId, ...draft }) {
      const raw = buildDraft(draft, address);
      const options = { folder: 'drafts', read: true };
      const id = await saveSealed(raw, { ...options, replaces: draftId }).catch((error) => {
        const isOldCopyGone = draftId && isStatus(error, 404);
        if (!isOldCopyGone) throw error;
        return saveSealed(raw, options);
      });
      if (draftId) forget(draftId, 'drafts');
      return { ...draft, id };
    },

    markAsRead: changing(markAsRead, { isRead: true }),
    markAsUnread: changing(markAsUnread, { isRead: false }),
    starEmails: changing(starEmails, { isStarred: true }),
    unstarEmails: changing(unstarEmails, { isStarred: false }),
    trashEmails: removing(trashEmails),
    archiveEmails: removing(archiveEmails),
    deleteEmails: removing(deleteEmails),

    close() {
      closed = true;
      opener.close();
      folders.clear();
      opened = null;
    },
  };
}
