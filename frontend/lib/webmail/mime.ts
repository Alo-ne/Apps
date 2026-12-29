import { toBase64 } from '../crypto';
import type { MailAddress, MailSummary } from '../mailSeal';
import type { DraftEmail, Email, EmailAddress } from './types';
import type { Address, Email as ParsedMail } from 'postal-mime';

type Bytes = Uint8Array<ArrayBuffer>;

const PREVIEW_LENGTH = 150;
const INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const MAX_ENCODED_WORD_BYTES = 45;
const MAX_INLINED_BYTES = 10 * 1024 * 1024;

const utf8 = (text: string) => new TextEncoder().encode(text) as Bytes;

// The parser only makes text from HTML when a text part sits beside it
async function textOfHtml(html: string): Promise<string> {
  const { default: PostalMime } = await import('postal-mime');
  const boundary = crypto.randomUUID();
  const { text } = await PostalMime.parse([
    `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, '', '', `--${boundary}`,
    'Content-Type: text/html; charset=utf-8', '', html, `--${boundary}--`,
  ].join('\n'));
  return text?.trim() ?? '';
}

export async function parseMail(raw: Bytes): Promise<ParsedMail> {
  const { default: PostalMime } = await import('postal-mime');
  const mail = await PostalMime.parse(raw);
  return mail.html && !mail.text?.trim() ? { ...mail, text: await textOfHtml(mail.html) } : mail;
}

const previewOf = (text = '') =>
  [...text.replace(/ \(https?:[^\s)]*\) /g, ' ').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()].slice(0, PREVIEW_LENGTH).join('');

export const addressesOf = (addresses: Address | Address[] = []): MailAddress[] =>
  [addresses].flat().flatMap((address) => address.group ?? [{ name: address.name, address: address.address ?? '' }]);

function isoDate(date?: string): string {
  const parsed = new Date(date ?? '');
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export const attachmentSize = (content: ArrayBuffer | Uint8Array | string) => typeof content === 'string' ? utf8(content).length : content.byteLength;

const emptySummary = (): MailSummary => (
  { from: { name: '', address: '' }, to: [], cc: [], subject: '', date: '', preview: '', attachments: [], messageId: '', inReplyTo: '' }
);

export async function summarize(raw: Bytes): Promise<MailSummary> {
  const mail = await parseMail(raw).catch(() => null);
  if (!mail) return emptySummary();
  const originalTo = mail.headers.find(({ key }) => key === 'x-original-to')?.value.trim();
  return {
    from: addressesOf(mail.from)[0] ?? { name: '', address: '' },
    to: addressesOf(mail.to),
    cc: addressesOf(mail.cc),
    subject: mail.subject ?? '',
    date: isoDate(mail.date),
    preview: previewOf(mail.text),
    attachments: mail.attachments.map(({ filename, mimeType, content }) => (
      { filename: filename || 'attachment', contentType: mimeType, size: attachmentSize(content) }
    )),
    messageId: mail.messageId ?? '',
    inReplyTo: mail.inReplyTo ?? '',
    ...(originalTo && { originalTo }),
  };
}

function encodeWords(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text) && !text.includes('=?')) return text;
  const words = [''];
  for (const char of text) {
    if (utf8(words[words.length - 1] + char).length > MAX_ENCODED_WORD_BYTES) words.push('');
    words[words.length - 1] += char;
  }
  return words.map((word) => `=?UTF-8?B?${toBase64(utf8(word))}?=`).join('\r\n ');
}

// Stops an address or subject from adding its own headers
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

const listHeader = (name: string, addresses: string[] = []) => addresses.length ? [`${name}: ${addresses.map(oneLine).join(',\r\n ')}`] : [];

export function buildDraft({ from, to, cc, bcc, subject, body }: Omit<DraftEmail, 'attachments'>, userEmail: string, date = new Date(), messageId?: string): Bytes {
  return utf8([
    `From: ${oneLine(from || userEmail)}`,
    ...listHeader('To', to),
    ...listHeader('Cc', cc),
    ...listHeader('Bcc', bcc),
    `Subject: ${encodeWords(oneLine(subject))}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    ...(messageId ? [`Message-ID: ${messageId}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    toBase64(utf8(body.text ?? '')).replace(/.{76}(?=.)/g, '$&\r\n'),
    '',
  ].join('\r\n'));
}

export const losesInEditor = ({ body, attachments }: Email) => !!body.html || attachments.length > 0;

// Each picture goes in once or a small email could fill the memory
export function withOwnImages({ html, attachments }: Pick<ParsedMail, 'html' | 'attachments'>): string | undefined {
  const images = new Map<string, ParsedMail['attachments'][number]>();
  for (const attachment of attachments) {
    const id = attachment.contentId?.replace(/^<|>$/g, '');
    if (id && !images.has(id) && /^image\/[\w.+-]+$/.test(attachment.mimeType)) images.set(id, attachment);
  }
  let left = MAX_INLINED_BYTES;
  return html?.replace(/cid:([^"'\s()<>&]+)/gi, (link, id: string) => {
    const image = images.get(id);
    if (!image || attachmentSize(image.content) > left) return link;
    images.delete(id);
    left -= attachmentSize(image.content);
    return `data:${image.mimeType};base64,${toBase64(new Uint8Array(image.content as ArrayBuffer))}`;
  });
}

export const asEmailAddress = ({ name, address }: MailAddress): EmailAddress => ({ name: name || undefined, address });
