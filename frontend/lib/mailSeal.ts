import type { Key } from 'hpke';
import { hkdf } from './accountKeys';
import { concat, randomBytes, toBase64 } from './crypto';
import { sign, SIGNATURE_LENGTH, verify, type SigningKey } from './signatures';
import { getSuite, openAliasDecryptionKey, PUBLIC_KEY_LENGTH, splitPublicKey, type UserKeys } from './userKeys';

type Bytes = Uint8Array<ArrayBuffer>;

// Must match the mail server or stored mail can't be read
const VERSION = 1;
const ALIAS_VERSION = 2;
const KEY_VERSION = 1;
const MAIL_INFO = 'alo.ne mail v1:';
const ALIAS_INFO = 'alo.ne mail alias v1:';
const ALIAS_SLOT_LENGTH = 1 + 1120 + 320 + 16;
const SUMMARY_INFO = 'alo.ne mail summary v1';
const MESSAGE_INFO = 'alo.ne mail message v1';
const SIGNATURE_PREFIX = 'alo.ne mail signature v1:';
const SECRET_LENGTH = 1120;
const SLOT_LENGTH = 1 + SECRET_LENGTH + 48;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const PADDING_STEP = 4096;
const MAX_SUMMARY_LENGTH = 16384;
const MAX_LISTED = 50;
const MAX_TEXT = 500;
const PREVIEW_LENGTH = 150;

const KIND_UNSIGNED = 0;
const KIND_SIGNED = 1;

const SUMMARY_TYPE = 'application/vnd.alone.sealed-summary';
const MESSAGE_TYPE = 'application/vnd.alone.sealed-message';

export type MailAddress = { name: string; address: string };

export type MailSummary = {
  from: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  date: string;
  preview: string;
  attachments: { filename: string; contentType: string; size: number }[];
  messageId: string;
  inReplyTo: string;
  originalTo?: string;
};

type Sender = { signingKey: SigningKey; publicKey: Bytes };
export type SealedFor = { address: string; publicKey: Bytes };
export type OpenedMessage = { raw: Bytes; alias?: string; signedBy?: { publicKey: Bytes; isValid: boolean } };
export type MailKeys = Pick<UserKeys, 'aliasRoot'>;

export class SealedMailError extends Error {}

const WRONG_KEY = "This email was changed, or it isn't for this mailbox";
const CHANGED = 'This email was changed after it was encrypted';

const utf8 = (text: string) => new TextEncoder().encode(text) as Bytes;

const slotInfo = (info: string, address: string) => concat(utf8(info), Uint8Array.of(VERSION, KEY_VERSION), utf8(address.toLowerCase()));

function checkVersion(part: Bytes, minLength: number): void {
  if (!part.length) throw new SealedMailError('Part of this email is missing');
  if (part[0] !== VERSION) throw new SealedMailError('This email needs a newer version of webmail, reload the page');
  if (part.length < minLength) throw new SealedMailError('Part of this email is missing');
}

async function partKey(mailKey: Bytes, info: string, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const key = await hkdf(mailKey, info);
  const imported = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, [usage]);
  key.fill(0);
  return imported;
}

const algorithm = (iv: Bytes): AesGcmParams => ({ name: 'AES-GCM', iv, additionalData: Uint8Array.of(VERSION) });

async function encryptPart(mailKey: Bytes, info: string, plaintext: Bytes): Promise<Bytes> {
  const iv = randomBytes(IV_LENGTH);
  const key = await partKey(mailKey, info, 'encrypt');
  return concat(iv, new Uint8Array(await crypto.subtle.encrypt(algorithm(iv), key, plaintext)));
}

async function decryptPart(mailKey: Bytes, info: string, data: Bytes): Promise<Bytes> {
  const key = await partKey(mailKey, info, 'decrypt');
  try {
    return new Uint8Array(await crypto.subtle.decrypt(algorithm(data.slice(0, IV_LENGTH)), key, data.subarray(IV_LENGTH)));
  } catch {
    throw new SealedMailError(CHANGED);
  }
}

async function openSlot(key: Key, info: string, address: string, slot: Bytes): Promise<Bytes> {
  if (slot[0] !== KEY_VERSION) throw new SealedMailError('This email was encrypted for a key this page doesn\'t know');
  const secretEnd = 1 + SECRET_LENGTH;
  const suite = await getSuite();
  try {
    return new Uint8Array(await suite.Open(key, slot.slice(1, secretEnd), slot.slice(secretEnd), { info: slotInfo(info, address) }));
  } catch {
    throw new SealedMailError(WRONG_KEY);
  }
}

const addressKeys = new WeakMap<CryptoKey, Map<string, Promise<Key>>>();

function addressKeyOf(aliasRoot: CryptoKey, address: string): Promise<Key> {
  const opened = addressKeys.get(aliasRoot) ?? new Map<string, Promise<Key>>();
  addressKeys.set(aliasRoot, opened);
  const key = opened.get(address) ?? openAliasDecryptionKey(aliasRoot, address);
  opened.set(address, key);
  return key;
}

async function openMailKey({ aliasRoot }: MailKeys, mailbox: string, summaryPart: Bytes): Promise<{ mailKey: Bytes; summary: Bytes; alias?: string }> {
  let key = await addressKeyOf(aliasRoot, mailbox.toLowerCase());
  let part = summaryPart;
  let alias: string | undefined;
  if (part[0] === ALIAS_VERSION && part.length > 1 + ALIAS_SLOT_LENGTH) {
    alias = new TextDecoder().decode(await openSlot(key, ALIAS_INFO, mailbox, part.slice(1, 1 + ALIAS_SLOT_LENGTH))).trimEnd();
    key = await addressKeyOf(aliasRoot, alias);
    part = part.slice(1 + ALIAS_SLOT_LENGTH);
  }
  checkVersion(part, 1 + SLOT_LENGTH + IV_LENGTH + TAG_LENGTH);
  const mailKey = await openSlot(key, MAIL_INFO, alias ?? mailbox, part.slice(1, 1 + SLOT_LENGTH));
  return { mailKey, summary: part.slice(1 + SLOT_LENGTH), alias };
}

function paddedLength(length: number): number {
  const step = Math.max(PADDING_STEP, 2 ** (31 - Math.clz32(length) - 3));
  return Math.ceil(length / step) * step;
}

const signedContent = (raw: Bytes) => concat(utf8(SIGNATURE_PREFIX), raw);

async function encodeMessage(raw: Bytes, sender?: Sender): Promise<Bytes> {
  const proof = sender ? concat(sender.publicKey, await sign(sender.signingKey, signedContent(raw))) : new Uint8Array();
  const message = new Uint8Array(paddedLength(5 + raw.length + proof.length));
  message[0] = sender ? KIND_SIGNED : KIND_UNSIGNED;
  new DataView(message.buffer).setUint32(1, raw.length);
  message.set(raw, 5);
  message.set(proof, 5 + raw.length);
  return message;
}

async function decodeMessage(message: Bytes): Promise<OpenedMessage> {
  if (message.length < 5) throw new SealedMailError(CHANGED);
  const isSigned = message[0] === KIND_SIGNED;
  if (!isSigned && message[0] !== KIND_UNSIGNED) throw new SealedMailError('This email needs a newer version of webmail, reload the page');
  const rawEnd = 5 + new DataView(message.buffer).getUint32(1);
  const end = rawEnd + (isSigned ? PUBLIC_KEY_LENGTH + SIGNATURE_LENGTH : 0);
  if (end > message.length || message.subarray(end).some((byte) => byte !== 0)) throw new SealedMailError(CHANGED);
  const raw = message.slice(5, rawEnd);
  if (!isSigned) return { raw };
  const publicKey = message.slice(rawEnd, rawEnd + PUBLIC_KEY_LENGTH);
  const signature = message.slice(rawEnd + PUBLIC_KEY_LENGTH, end);
  const isValid = await verify(splitPublicKey(publicKey).signing, signature, signedContent(raw)).catch(() => false);
  return { raw, signedBy: { publicKey, isValid } };
}

const cut = (text: string, length: number) => text.length > length ? [...text].slice(0, length).join('') : text;

const cutAddresses = (addresses: MailAddress[], length: number) =>
  addresses.map(({ name, address }) => ({ name: cut(name, length), address: cut(address, length) }));

function cutSummary(summary: MailSummary, length: number): MailSummary {
  const to = summary.to.slice(0, MAX_LISTED);
  return {
    from: cutAddresses([summary.from], length)[0],
    to: cutAddresses(to, length),
    cc: cutAddresses(summary.cc.slice(0, MAX_LISTED - to.length), length),
    subject: cut(summary.subject, length),
    date: summary.date,
    preview: cut(summary.preview, PREVIEW_LENGTH),
    attachments: summary.attachments.slice(0, MAX_LISTED).map(({ filename, contentType, size }) => (
      { filename: cut(filename, length), contentType: cut(contentType, length), size }
    )),
    messageId: cut(summary.messageId, length),
    inReplyTo: cut(summary.inReplyTo, length),
    ...(summary.originalTo && { originalTo: cut(summary.originalTo, length) }),
  };
}

function encodeSummary(summary: MailSummary): Bytes {
  let length = MAX_TEXT;
  let json = utf8(JSON.stringify(cutSummary(summary, length)));
  while (json.length >= MAX_SUMMARY_LENGTH) {
    length = Math.floor(length / 2);
    json = utf8(JSON.stringify(cutSummary(summary, length)));
  }
  const padded = new Uint8Array(Math.ceil(json.length / PADDING_STEP) * PADDING_STEP).fill(0x20);
  padded.set(json);
  return padded;
}

const textOf = (value: unknown) => typeof value === 'string' ? value : '';
const listOf = (value: unknown) => Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
const addressOf = (value?: Partial<MailAddress>): MailAddress => ({ name: textOf(value?.name), address: textOf(value?.address) });

function decodeSummary(plaintext: Bytes): MailSummary {
  let summary: Partial<MailSummary> | null;
  try {
    summary = JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    summary = null;
  }
  if (!summary || typeof summary !== 'object') throw new SealedMailError("This email's summary can't be read");
  return {
    from: addressOf(summary.from),
    to: listOf(summary.to).map(addressOf),
    cc: listOf(summary.cc).map(addressOf),
    subject: textOf(summary.subject),
    date: textOf(summary.date),
    preview: textOf(summary.preview),
    attachments: listOf(summary.attachments).map(({ filename, contentType, size }) => (
      { filename: textOf(filename), contentType: textOf(contentType), size: Number(size) || 0 }
    )),
    messageId: textOf(summary.messageId),
    inReplyTo: textOf(summary.inReplyTo),
    ...(summary.originalTo && { originalTo: textOf(summary.originalTo) }),
  };
}

export async function openSummary(keys: MailKeys, mailbox: string, summaryPart: Bytes): Promise<MailSummary> {
  const { mailKey, summary, alias } = await openMailKey(keys, mailbox, summaryPart);
  return { ...decodeSummary(await decryptPart(mailKey, SUMMARY_INFO, summary)), ...(alias && { originalTo: alias }) };
}

export async function openSignedMessage(keys: MailKeys, mailbox: string, summaryPart: Bytes, messagePart: Bytes): Promise<OpenedMessage> {
  checkVersion(messagePart, 1 + IV_LENGTH + TAG_LENGTH);
  const { mailKey, alias } = await openMailKey(keys, mailbox, summaryPart);
  return { ...await decodeMessage(await decryptPart(mailKey, MESSAGE_INFO, messagePart.slice(1))), alias };
}

export const openMessage = async (keys: MailKeys, mailbox: string, summaryPart: Bytes, messagePart: Bytes): Promise<Bytes> =>
  (await openSignedMessage(keys, mailbox, summaryPart, messagePart)).raw;

export async function sealForAll(recipients: SealedFor[], raw: Bytes, summary: MailSummary, sender?: Sender): Promise<{ summaryParts: Bytes[]; messagePart: Bytes }> {
  const suite = await getSuite();
  const mailKey = randomBytes(32);
  const version = Uint8Array.of(VERSION);
  const summaryParts = await Promise.all(recipients.map(async ({ address, publicKey }) => {
    const encryptionKey = await suite.DeserializePublicKey(splitPublicKey(publicKey).encryption);
    const { encapsulatedSecret, ciphertext } = await suite.Seal(encryptionKey, mailKey, { info: slotInfo(MAIL_INFO, address) });
    return concat(version, Uint8Array.of(KEY_VERSION), encapsulatedSecret, ciphertext, await encryptPart(mailKey, SUMMARY_INFO, encodeSummary(summary)));
  }));
  const messagePart = concat(version, await encryptPart(mailKey, MESSAGE_INFO, await encodeMessage(raw, sender)));
  mailKey.fill(0);
  return { summaryParts, messagePart };
}

async function sealParts(publicKey: Bytes, mailbox: string, raw: Bytes, summary: MailSummary): Promise<{ summaryPart: Bytes; messagePart: Bytes }> {
  const { summaryParts: [summaryPart], messagePart } = await sealForAll([{ address: mailbox, publicKey }], raw, summary);
  return { summaryPart, messagePart };
}

const randomHex = () => Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, '0')).join('');

const base64Lines = (bytes: Bytes) => toBase64(bytes).replace(/.{76}(?=.)/g, '$&\r\n');

export async function sealMail(publicKey: Bytes, mailbox: string, raw: Bytes, summary: MailSummary, received: Date): Promise<{ mail: Bytes; summaryPart: Bytes }> {
  const { summaryPart, messagePart } = await sealParts(publicKey, mailbox, raw, summary);
  const boundary = randomHex();
  const part = (type: string, bytes: Bytes) => [`--${boundary}`, `Content-Type: ${type}`, 'Content-Transfer-Encoding: base64', '', base64Lines(bytes)];
  const mail = utf8([
    `Date: ${received.toUTCString().replace('GMT', '+0000')}`,
    'From: "Private mail" <private@alo.ne>',
    'Subject: Sealed message',
    `Message-ID: <${randomHex()}@alo.ne>`,
    'X-Alone-Sealed: 1',
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    ...part(SUMMARY_TYPE, summaryPart),
    ...part(MESSAGE_TYPE, messagePart),
    `--${boundary}--`,
    '',
  ].join('\r\n'));
  return { mail, summaryPart };
}
