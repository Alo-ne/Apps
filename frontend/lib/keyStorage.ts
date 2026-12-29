const PREF_KEY = "e2ee_key_storage_mode";
const PASSWORDS_PREF_KEY = "passwords_key_storage_mode";

const FOLDER_KEYS = "folderKeys";

export type KeyStorageMode = "session" | "memory";

type Store = {
  load(): Record<string, string>;
  save(id: string, keyHex: string): void;
  remove(id: string): void;
  clear(): void;
  applyMode(mode: KeyStorageMode, current: Record<string, string>): void;
};

function readMode(key: string): KeyStorageMode | null {
  try {
    const mode = localStorage.getItem(key);
    if (mode === "session" || mode === "memory") return mode;
  } catch {}
  return null;
}

export const getKeyStorageMode = (): KeyStorageMode => readMode(PREF_KEY) ?? "session";

// Falls back to the old shared setting so nobody gets a looser one
export const getPasswordsStorageMode = (): KeyStorageMode => readMode(PASSWORDS_PREF_KEY) ?? getKeyStorageMode();

const APP_LOCK_DAYS = "app_lock_days";

export const getAppLockDays = () => Number(localStorage.getItem(APP_LOCK_DAYS)) || 365;
export const setAppLockDays = (days: number) => localStorage.setItem(APP_LOCK_DAYS, String(days));

function makeStore(storageKey: string, getMode: () => KeyStorageMode): Store {
  let memoryStore: Record<string, string> = {};

  const persist = () => {
    if (getMode() === "session") {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(memoryStore));
      } catch {}
    }
  };

  return {
    load() {
      if (getMode() === "session") {
        try {
          const stored = sessionStorage.getItem(storageKey);
          if (stored) {
            const parsed = JSON.parse(stored);
            memoryStore = { ...parsed };
            return parsed;
          }
        } catch {}
      }
      return { ...memoryStore };
    },
    save(id, keyHex) {
      memoryStore[id] = keyHex;
      persist();
    },
    remove(id) {
      delete memoryStore[id];
      persist();
    },
    clear() {
      memoryStore = {};
      try { sessionStorage.removeItem(storageKey); } catch {}
    },
    applyMode(mode, current) {
      memoryStore = { ...current };
      if (mode === "memory") {
        try { sessionStorage.removeItem(storageKey); } catch {}
      } else {
        try { sessionStorage.setItem(storageKey, JSON.stringify(current)); } catch {}
      }
    },
  };
}

export const folderKeys = makeStore(FOLDER_KEYS, getKeyStorageMode);

// Leftover session copies from before a switch to memory mode
if (typeof window !== "undefined" && getKeyStorageMode() === "memory") {
  try { sessionStorage.removeItem(FOLDER_KEYS); } catch {}
}

export function setPasswordsStorageMode(mode: KeyStorageMode): void {
  try {
    localStorage.setItem(PASSWORDS_PREF_KEY, mode);
  } catch {}
}

export function setKeyStorageMode(mode: KeyStorageMode): void {
  // Stops Passwords from following this change
  setPasswordsStorageMode(getPasswordsStorageMode());
  const current = folderKeys.load();
  try {
    localStorage.setItem(PREF_KEY, mode);
  } catch {}
  folderKeys.applyMode(mode, current);
}

export function savedFolderKeyCount(): number {
  try {
    return Object.keys(JSON.parse(sessionStorage.getItem(FOLDER_KEYS) ?? "{}")).length;
  } catch {
    return 0;
  }
}
