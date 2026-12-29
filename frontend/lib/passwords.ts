import { API_ROOT } from './config';
import { twoFactorHeader } from './twoFactor';
import { getAccessToken } from './user';

export type PasswordUser = { id: string; username: string; publicKey: string };

export type PasswordShare = { user: PasswordUser; viaFolder: boolean; canEdit: boolean; accepted: boolean };

export type PasswordItem = {
  id: string;
  version: number;
  owner: PasswordUser;
  ciphertext: string;
  wrappedKey: string;
  folderId: string | null;
  isVault: boolean;
  viaFolder: boolean;
  canEdit: boolean;
  locked: boolean;
  shares: PasswordShare[];
};

export type PasswordInvite = PasswordItem & { isEntry: boolean };

export type PasswordActivity = {
  id: number;
  entryId: string | null;
  folderId: string | null;
  log: string;
  contents?: string;
  // 0 is from before versions were counted
  version?: number;
};

export type PasswordRecord = { log: string; contents?: string };

export type StoredPasswordKeys = { salt: string; publicKey: string; wrappedSeed: string; settings?: string | null; twoFactorServices: number };

export type SealedContents = { ciphertext: string; shares: { userId: string; wrappedKey: string; viaFolder: boolean }[] };
export type SealedFolder = SealedContents & { version?: number; folderId: string | null };
export type SealedEntry = SealedFolder & { record: PasswordRecord };
export type NewEntry = SealedContents & { id: string; record: PasswordRecord; oldVersions: PasswordRecord[] };
export type EntryEdit = { version: number; ciphertext: string; record: PasswordRecord };
export type NewFolder = SealedFolder & { id: string; isVault: boolean; log: string };
export type SealedItem = SealedFolder & { id: string };
export type FolderUpdate = SealedFolder & { folders?: SealedItem[]; entries?: SealedItem[]; log: string };

export type NewShare = { userId: string; version: number; wrappedKey: string; ownerKey: string; canEdit: boolean; log: string };
export type NewShareItem = { id: string; version: number; wrappedKey: string };
export type NewFolderShare = NewShare & { folders: NewShareItem[]; entries: NewShareItem[] };

export class OfflineError extends Error {}

async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, token = getAccessToken()): Promise<T> {
  const resp = await fetch(`${API_ROOT}/passwords${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...twoFactorHeader(),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  }).catch(() => { throw new OfflineError("Couldn't reach alo.ne, check your connection"); });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) throw new Error(data?.error || 'Something went wrong, try again');
  return data;
}

export const getPasswordKeys = (token?: string) => request<StoredPasswordKeys>('GET', '/keys', undefined, token);
export const setKeySettings = (settings: string, token?: string) => request('PUT', '/keys/settings', { settings }, token);

export const getPasswordRecipient = (username: string) =>
  request<PasswordUser>('GET', `/recipient?username=${encodeURIComponent(username)}`);

export type PasswordList = {
  folders: PasswordItem[]; entries: PasswordItem[]; invites: PasswordInvite[]; users: PasswordUser[]; isPremium: boolean;
};

type SentItem = Omit<PasswordItem, 'owner' | 'shares'> & { ownerId: string; shares: (Omit<PasswordShare, 'user'> & { userId: string })[] };
type SentList = {
  folders: SentItem[]; entries: SentItem[]; invites: (SentItem & { isEntry: boolean })[]; users: PasswordUser[]; isPremium: boolean;
};

export async function getPasswords(): Promise<PasswordList> {
  const { folders, entries, invites, users, isPremium } = await request<SentList>('GET', '');
  const byId = new Map(users.map((user) => [user.id, user]));
  const withUsers = <T extends SentItem>({ ownerId, shares, ...item }: T) => ({
    ...item,
    owner: byId.get(ownerId)!,
    shares: shares.map(({ userId, ...share }) => ({ ...share, user: byId.get(userId)! })),
  });
  return { folders: folders.map(withUsers), entries: entries.map(withUsers), invites: invites.map(withUsers), users, isPremium };
}

export const getPasswordActivity = (entryId?: string, before?: number, withContents = false) =>
  request<PasswordActivity[]>('GET', `/activity?${new URLSearchParams({
    ...entryId && { entry: entryId }, ...before && { before: String(before) }, ...withContents && { contents: 'true' },
  })}`);
export const getOldestActivity = (vaultId: string | null, after?: number) =>
  request<PasswordActivity[]>('GET', `/activity/oldest?${new URLSearchParams({ ...vaultId && { vault: vaultId }, ...after && { after: String(after) } })}`);
export const ACTIVITY_PER_DELETE = 500;
export const deleteActivity =(ids: number[]) => request<object>('DELETE', '/activity', { ids });
export const getLatestChange = async () => (await request<{ latest: string }>('GET', '/activity/latest')).latest;

export const ENTRIES_PER_REQUEST = 100;
export const createEntries = (folderId: string | null, entries: NewEntry[]) => request<object>('POST', '/entries', { folderId, entries });
export const editEntry = (id: string, edit: EntryEdit) => request<object>('PUT', `/entries/${id}/contents`, edit);
export const updateEntry = (id: string, entry: SealedEntry) => request<object>('PUT', `/entries/${id}`, entry);
export const deleteEntry = (id: string, log: string) => request<object>('DELETE', `/entries/${id}`, { log });
export const shareEntry = (id: string, share: NewShare) => request<object>('POST', `/entries/${id}/shares`, share);
export const acceptEntry = (id: string) => request<object>('POST', `/entries/${id}/shares/me`);
export const addEntryActivity = (id: string, log: string) => request<object>('POST', `/entries/${id}/activity`, { log });
export const setEntryEditor = (id: string, userId: string, canEdit: boolean, log: string) =>
  request<object>('PUT', `/entries/${id}/shares/${userId}`, { canEdit, log });
export const removeFromEntry = (id: string, userId: string, log: string) => request<object>('DELETE', `/entries/${id}/shares/${userId}`, { log });
export const leaveEntry = (id: string, log: string) => request<object>('DELETE', `/entries/${id}/shares/me`, { log });

export const ITEMS_PER_REQUEST = 200;
export const replaceKeys = (folders: SealedItem[], entries: SealedItem[]) => request<object>('PUT', '/items', { folders, entries });

export const createFolder = (folder: NewFolder) => request<object>('POST', '/folders', folder);
export const updateFolder = (id: string, folder: FolderUpdate) => request<object>('PUT', `/folders/${id}`, folder);
export const deleteFolder = (id: string, log: string) => request<object>('DELETE', `/folders/${id}`, { log });
export const deleteFolderWithItems = (id: string, log: string) => request<object>('DELETE', `/folders/${id}/items`, { log });
export const shareFolder = (id: string, share: NewFolderShare) => request<object>('POST', `/folders/${id}/shares`, share);
export const acceptFolder = (id: string, log: string) => request<object>('POST', `/folders/${id}/shares/me`, { log });
export const setFolderEditor = (id: string, userId: string, canEdit: boolean, log: string) =>
  request<object>('PUT', `/folders/${id}/shares/${userId}`, { canEdit, log });
export const removeFromFolder = (id: string, userId: string, log: string) => request<object>('DELETE', `/folders/${id}/shares/${userId}`, { log });
export const leaveFolder = (id: string, log: string) => request<object>('DELETE', `/folders/${id}/shares/me`, { log });
