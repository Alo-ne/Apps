import { API_ROOT } from '../config';
import { saveBlob } from '../saveBlob';
import { twoFactorHeader } from '../twoFactor';
import { getAccessToken } from '../user';
import type {
  Email,
  EmailListParams,
  EmailListResponse,
  SendEmailRequest,
  DraftEmail,
  Delivery,
  FolderCount,
} from './types';

// Sent once and sealed, after that the server keeps it locked with the login cookie
async function requestSession(path: string, body: object, proof?: Record<string, string>): Promise<void> {
  const response = await fetch(`${API_ROOT}/webmail/session${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}`, ...proof, ...twoFactorHeader() },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Invalid email password');
}

export const requestPrivateSession = (body: object, proof: Record<string, string>) => requestSession('/private', body, proof);
export const startWebmailSession = (password: string) => requestSession('', { password });

type PrivateSession = { open: () => Promise<void>; renewing?: Promise<void> };
let privateSession: PrivateSession | null = null;
let isOpen = false;

export const hasWebmailSession = (): boolean => isOpen;

export function endWebmailSession(): void {
  privateSession = null;
  isOpen = false;
  if (!getAccessToken()) return;
  fetch(`${API_ROOT}/webmail/session`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${getAccessToken()}` },
    credentials: 'include',
  }).catch(() => {});
}

export async function openPrivateSession(open: (proof: Record<string, string>) => Promise<void>, signal?: AbortSignal): Promise<() => void> {
  // Locking in another tab forgets the code before this one has saved its draft
  const proof = twoFactorHeader();
  await open(proof);
  if (signal?.aborted) {
    if (!privateSession) endWebmailSession();
    signal.throwIfAborted();
  }
  const session: PrivateSession = { open: () => open(proof) };
  privateSession = session;
  return () => { if (privateSession === session) endWebmailSession(); };
}

const renew = (session: PrivateSession) => session.renewing ??= session.open().then(() => {
  if (!privateSession) endWebmailSession();
}).finally(() => { session.renewing = undefined; });

export class WebmailError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function webmailRequest(endpoint: string, options: RequestInit = {}, renewed = false): Promise<Response> {
  const session = privateSession;
  if (!getAccessToken()) throw new Error('No access token available');

  const response = await fetch(`${API_ROOT}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getAccessToken()}`,
      ...options.headers,
    },
  });

  if (response.status === 401 && session && !renewed) {
    if (privateSession === session) await renew(session);
    if (privateSession !== session) throw new Error('Webmail is locked');
    return webmailRequest(endpoint, options, true);
  }

  isOpen = response.status !== 401;
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (!session && data?.error === 'Invalid email credentials') endWebmailSession();
    throw new WebmailError(data?.error || `Request failed (${response.status})`, response.status);
  }

  return response;
}

async function authFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  return (await webmailRequest(endpoint, options)).json();
}

export async function getEmails(
  params: EmailListParams = {}
): Promise<EmailListResponse> {
  const searchParams = new URLSearchParams();

  if (params.folder) searchParams.set('folder', params.folder);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.address) searchParams.set('address', params.address);

  const queryString = searchParams.toString();
  const endpoint = `/webmail/emails${queryString ? `?${queryString}` : ''}`;

  return authFetch<EmailListResponse>(endpoint);
}

export async function getEmail(uid: string, folder: string = 'inbox'): Promise<Email> {
  return authFetch<Email>(`/webmail/email/${uid}?${new URLSearchParams({ folder })}`);
}

export async function markAsRead(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/read', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function markAsUnread(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/unread', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function starEmails(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/star', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function unstarEmails(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/unstar', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function trashEmails(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/trash', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function deleteEmails(uids: string[], folder: string = 'trash'): Promise<void> {
  await authFetch('/webmail/delete', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function archiveEmails(uids: string[], folder: string = 'inbox'): Promise<void> {
  await authFetch('/webmail/archive', {
    method: 'POST',
    body: JSON.stringify({ uids: uids.map(Number), folder }),
  });
}

export async function sendEmail(
  request: SendEmailRequest
): Promise<{ message: string }> {
  return authFetch('/webmail/send', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export async function saveDraft(draft: DraftEmail): Promise<DraftEmail> {
  return authFetch('/webmail/draft', {
    method: 'POST',
    body: JSON.stringify(draft),
  });
}

export async function getFolderCounts(): Promise<FolderCount[]> {
  const response = await authFetch<{ counts: FolderCount[] }>('/webmail/folders/counts');
  return response.counts;
}

export async function getWebmailAliases(): Promise<{ email: string; aliases: string[] }> {
  return authFetch<{ email: string; aliases: string[] }>('/webmail/aliases');
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatEmailDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (days === 1) {
    return 'Yesterday';
  } else if (days < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  } else if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } else {
    return date.toLocaleDateString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
}

export function getDisplayName(email: { name?: string; address: string }): string {
  return email.name || email.address.split('@')[0];
}

export async function downloadAttachment(emailUid: string, attachmentId: string, folder: string = 'inbox'): Promise<Blob> {
  const response = await webmailRequest(`/webmail/attachment/${emailUid}/${attachmentId}?folder=${encodeURIComponent(folder)}`);
  return response.blob();
}

export async function getEmailRaw(uid: string, folder: string = 'inbox'): Promise<string> {
  const response = await webmailRequest(`/webmail/email/${uid}/raw?folder=${folder}`);
  return response.text();
}

export const downloadEml = (raw: BlobPart, name: string) => saveBlob(new Blob([raw], { type: 'message/rfc822' }), `${name}.eml`);

export type Mailbox = {
  isPrivate: boolean;
  getEmails: typeof getEmails;
  getEmail: typeof getEmail;
  markAsRead: typeof markAsRead;
  markAsUnread: typeof markAsUnread;
  starEmails: typeof starEmails;
  unstarEmails: typeof unstarEmails;
  trashEmails: typeof trashEmails;
  archiveEmails: typeof archiveEmails;
  deleteEmails: typeof deleteEmails;
  sendEmail: (request: SendEmailRequest) => Promise<{ message: string; problem?: string }>;
  saveDraft: typeof saveDraft;
  downloadAttachment: typeof downloadAttachment;
  getEmailRaw: (uid: string, folder?: string) => Promise<BlobPart>;
  checkDelivery?: (from: string, addresses: string[]) => Promise<Delivery>;
  acceptChange?: (change: Extract<Delivery, { way: 'ask' }>) => Promise<void>;
};

export const normalMailbox: Mailbox = {
  isPrivate: false,
  getEmails,
  getEmail,
  markAsRead,
  markAsUnread,
  starEmails,
  unstarEmails,
  trashEmails,
  archiveEmails,
  deleteEmails,
  async sendEmail(request) {
    const { message, raw } = await sendEmail(request) as { message: string; raw?: string };
    return { message, problem: raw && "Your email was sent, but your mailbox is private now, so there's no copy in Sent. Reload this page" };
  },
  saveDraft,
  downloadAttachment,
  getEmailRaw,
};
