import { API_ROOT } from './config';
import { twoFactorHeader } from './twoFactor';
import { getAccessToken } from './user';

// all base64, the server just sees noise
export type LedgerError = { error: string; status: number };
export type LedgerResult<T> = T | LedgerError;

export function isLedgerError(r: unknown): r is LedgerError {
  return !!r && typeof r === 'object' && typeof (r as { error?: unknown }).error === 'string';
}

export type LedgerRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export type LedgerSummary = {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerPublicKey: string | null;
  isOwner: boolean;
  role: LedgerRole;
  accepted: boolean;
  wrappedKey: string | null;
  keyVersion: number;
  memberKeyVersion: number;
  version: number;
  frozen: boolean;
  require2FA: boolean;
  createdAt: string;
};

export type LedgerList = { ledgers: LedgerSummary[]; isMember: boolean; canCreate: boolean };

export type LedgerMember = {
  userId: string;
  username: string;
  role: LedgerRole;
  accepted: boolean;
  publicKey?: string | null;
};

export type LedgerBlob = { id: string; data: string; version: number; keyVersion: number };
export type LedgerBlobRef = { id: string; version: number; keyVersion: number };

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

// What the server says when the owner requires 2FA
export const NEEDS_2FA_CODE = 'Enter your 2FA code to open this ledger';
export const NEEDS_2FA_SETUP = 'This ledger needs 2FA on your account';

export const LEDGER_CHANGED = 'Ledger changed, reload';

function friendly(status: number, raw: string): string {
  if (status === 0) return "Can't reach Ledger right now. Check your connection and try again";
  if (status === 401) return 'Your session expired. Refresh the page to sign in again';
  if (status >= 500) return 'Something went wrong on our side. Try again in a moment';
  // Never expected for keys this client makes
  if (status === 400 && raw === 'Invalid key') return 'Something went wrong with the encryption keys. Reload the page and try again';
  return raw || 'That did not work. Try again';
}

async function request<T>(method: Method, path: string, body?: unknown): Promise<LedgerResult<T>> {
  const headers: Record<string, string> = { Authorization: `Bearer ${getAccessToken()}`, ...twoFactorHeader() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let resp: Response;
  try {
    resp = await fetch(`${API_ROOT}/ledger${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return { error: friendly(0, ''), status: 0 };
  }

  let data: { error?: unknown } | null = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  const raw = data && typeof data.error === 'string' ? data.error : '';
  if (!resp.ok || raw) return { error: friendly(resp.status, raw), status: resp.status };
  return (data ?? {}) as T;
}

const enc = encodeURIComponent;

export type AccountCheck = { currentPassword: string; totpCode: string };

export const setRequire2FA = (id: string, require: boolean, check: AccountCheck) =>
  request<object>('PUT', `/${enc(id)}/require-2fa`, { require, ...check });

export const getLedgers = () => request<LedgerList>('GET', '');

export const createLedger = (id: string, ownerKey: string) => request<{ ledgerId: string }>('POST', '', { id, ownerKey });

export const deleteLedger = (id: string, check: AccountCheck) => request<object>('DELETE', `/${enc(id)}`, check);

export const leaveLedger = (id: string) => request<object>('POST', `/${enc(id)}/leave`);

export const acceptLedger = (id: string) => request<object>('POST', `/${enc(id)}/accept`);

export const getMembers = (id: string) =>
  request<{ keyVersion: number; members: LedgerMember[] }>('GET', `/${enc(id)}/members`);

export const addMember = (
  id: string,
  body: { userId: string; version: number; wrappedKey: string; ownerKey: string; canEdit: boolean },
) => request<object>('POST', `/${enc(id)}/members`, body);

export const setMemberEditor = (id: string, userId: string, canEdit: boolean) =>
  request<object>('PUT', `/${enc(id)}/members/${enc(userId)}`, { canEdit });

export const removeMember = (id: string, userId: string) => request<object>('DELETE', `/${enc(id)}/members/${enc(userId)}`);

export const rotateLedger = (
  id: string,
  body: {
    version: number
    keyVersion: number
    ownerKey: string
    members: { userId: string; wrappedKey: string }[]
    blobs: { id: string; data: string; oldId: string; version: number }[]
    drop: { oldId: string; version: number }[]
  },
) => request<{ keyVersion: number }>('POST', `/${enc(id)}/rotate`, body);

export const getBlobs = (id: string, ids: string[]) =>
  request<{ keyVersion: number; blobs: LedgerBlob[] }>('GET', `/${enc(id)}/blobs?ids=${ids.join(',')}`);

export const getBlobIndex = (id: string) =>
  request<{ keyVersion: number; blobs: LedgerBlobRef[] }>('GET', `/${enc(id)}/blobs/index`);

export const putBlob = (id: string, blobId: string, body: { data: string; version: number; keyVersion: number }) =>
  request<{ version: number }>('PUT', `/${enc(id)}/blobs/${enc(blobId)}`, body);
