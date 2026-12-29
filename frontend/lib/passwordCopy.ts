import { getPasswordsStorageMode } from './keyStorage';
import { getPasswordKeys, getPasswords, OfflineError, type PasswordList, type StoredPasswordKeys } from './passwords';
import { hasUserKeys, withVaultStore } from './userKeys';

type Copies = { keys: StoredPasswordKeys; list: PasswordList };
type Copy<T> = { userId: string; savedAt: number; value: T; version: number };

// Raise it when the server's answer changes shape
const COPY_VERSION = 2;

export type Loaded<T> = { value: T; savedAt?: number };

async function orCopy<K extends keyof Copies>(name: K, userId: string, load: () => Promise<Copies[K]>): Promise<Loaded<Copies[K]>> {
  const key = `copy-${name}`;
  try {
    const value = await load();
    if (getPasswordsStorageMode() !== 'memory') {
      const copy: Copy<Copies[K]> = { userId, savedAt: Date.now(), value, version: COPY_VERSION };
      await withVaultStore('readwrite', (store) => {
        // Checked this late because a load can finish after logging out
        if (!hasUserKeys(userId)) throw new Error('Passwords is locked');
        return store.put(copy, key);
      }).catch(() => {});
    }
    return { value };
  } catch (error) {
    if (!(error instanceof OfflineError)) throw error;
    const copy = await withVaultStore<Copy<Copies[K]> | undefined>('readonly', (store) => store.get(key)).catch(() => undefined);
    if (copy?.userId !== userId || copy.version !== COPY_VERSION) throw error;
    return copy;
  }
}

export const loadPasswordKeys = (userId: string) => orCopy('keys', userId, () => getPasswordKeys());
export const loadPasswordList = (userId: string) => orCopy('list', userId, getPasswords);
