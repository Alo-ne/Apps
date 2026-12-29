import { concat, fromBase64, randomBytes, toBase64 } from './crypto';
import {
  getKeyStorageMode, getPasswordsStorageMode, setAppLockDays, setKeyStorageMode, setPasswordsStorageMode, type KeyStorageMode,
} from './keyStorage';
import { getPasswordKeys, setKeySettings } from './passwords';
import { loadUserKeys, storeUserKeys, type UserKeys } from './userKeys';

export type KeySettings = { passwords: KeyStorageMode; files: KeyStorageMode; appDays?: number };

const utf8 = (text: string) => new TextEncoder().encode(text);

const INFO = utf8('alo.ne key settings v1');
const IV_LENGTH = 12;
// Must match the server
const PADDED_LENGTH = 256;
const CLAIMED = 'key_settings_claimed';

const unsentKey = (userId: string) => `key_settings_unsent_${userId}`;

const algorithm = (iv: Uint8Array<ArrayBuffer>): AesGcmParams => ({ name: 'AES-GCM', iv, additionalData: INFO });

async function seal({ ownerKey }: UserKeys, settings: KeySettings): Promise<string> {
  const iv = randomBytes(IV_LENGTH);
  const padded = utf8(JSON.stringify(settings).padEnd(PADDED_LENGTH));
  return toBase64(concat(iv, new Uint8Array(await crypto.subtle.encrypt(algorithm(iv), ownerKey, padded))));
}

async function open({ ownerKey }: UserKeys, sealed: string): Promise<KeySettings> {
  const data = fromBase64(sealed);
  const opened = await crypto.subtle.decrypt(algorithm(data.slice(0, IV_LENGTH)), ownerKey, data.slice(IV_LENGTH));
  return JSON.parse(new TextDecoder().decode(opened));
}

async function savedSettings(keys: UserKeys, sealed?: string | null): Promise<KeySettings> {
  if (!sealed) {
    return localStorage.getItem(CLAIMED)
      ? { passwords: 'session', files: 'session' }
      : { passwords: getPasswordsStorageMode(), files: getKeyStorageMode() };
  }
  return open(keys, sealed).catch((error): KeySettings => {
    console.error('These key settings were damaged or tampered with, locking on every refresh', error);
    return { passwords: 'memory', files: 'memory' };
  });
}

// Never looser because the server could send back an older choice
async function applyStricter({ passwords, files }: KeySettings): Promise<void> {
  if (files === 'memory' && getKeyStorageMode() !== 'memory') setKeyStorageMode('memory');
  if (passwords === 'memory' && getPasswordsStorageMode() !== 'memory') setPasswordsStorageMode('memory');
  if (getPasswordsStorageMode() === 'memory') await storeUserKeys();
}

async function sync(keys: UserKeys, sealed?: string | null, token?: string): Promise<void> {
  const key = unsentKey(keys.userId);
  const unsent = localStorage.getItem(key);
  const settings: KeySettings = { ...await savedSettings(keys, sealed), ...JSON.parse(unsent ?? '{}') };
  await applyStricter(settings);
  if (settings.appDays) setAppLockDays(settings.appDays);
  if (unsent || !sealed && Object.values(settings).includes('memory')) {
    await setKeySettings(await seal(keys, settings), token);
    if (localStorage.getItem(key) === unsent) localStorage.removeItem(key);
  }
  localStorage.setItem(CLAIMED, '1');
}

export async function syncKeySettings(keys: UserKeys, sealed?: string | null, token?: string): Promise<void> {
  await sync(keys, sealed, token).catch((error) => console.error('Could not sync the key settings', error));
}

// One at a time or an older choice could arrive last
let sharing: Promise<unknown> = Promise.resolve();

export async function shareKeySettings(userId: string, changed: Partial<KeySettings>): Promise<boolean> {
  const key = unsentKey(userId);
  localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), ...changed }));
  const shared = sharing.then(async () => {
    const keys = await loadUserKeys(userId);
    if (keys) await sync(keys, (await getPasswordKeys()).settings);
    return !!keys;
  }).catch((error) => {
    console.error('Could not save the key settings', error);
    return false;
  });
  sharing = shared;
  return shared;
}

export function areKeySettingsShared(userId?: string): boolean {
  try {
    return !userId || !localStorage.getItem(unsentKey(userId));
  } catch {
    return true;
  }
}
