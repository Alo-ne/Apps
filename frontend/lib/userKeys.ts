import type { CipherSuite, Key } from 'hpke';
import { deriveSecret, hkdf, importSecret } from './accountKeys';
import { concat, cryptoSupports, fromBase64, hashKey, randomBytes, toBase64 } from './crypto';
import { getAppLockDays, getPasswordsStorageMode } from './keyStorage';
import type { PasswordUser } from './passwords';
import {
  hasMlDsa, openNobleMlDsaKey, openSigningKey, sign, SIGNATURE_LENGTH, SIGNING_KEY_LENGTH, signingPublicKey, unwrapMlDsaKey, verify,
  type SigningKey, type SigningSeeds,
} from './signatures';
import { forgetTwoFactorProof, saveTwoFactorProof, twoFactorProof } from './twoFactor';

// Changing any of these loses every saved password
const SIGNING_INFO = 'alo.ne vault signing v1';
const ML_DSA_INFO = 'alo.ne vault ml-dsa v1';
const ENCRYPTION_INFO = 'alo.ne vault encryption v1';
const OWNER_INFO = 'alo.ne vault owner v1';
const ALIAS_ROOT_INFO = 'alo.ne alias root v1';
const ALIAS_INFO = 'alo.ne alias v1:';

const KEM = 'MLKEM768-X25519';

// Must match the server
export const KEY_VERSION = 1;
const ENCRYPTION_KEY_LENGTH = 1216;
export const PUBLIC_KEY_LENGTH = 1 + ENCRYPTION_KEY_LENGTH + SIGNING_KEY_LENGTH;

const SHARE_PREFIX = 'alo.ne share v1:';
const SECRET_LENGTH = 1120;

const UNSUPPORTED = 'This browser is too old for Passwords, update it and try again';

export type SealedSeed = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; data: Uint8Array<ArrayBuffer> };

type StoredKeys = {
  userId: string;
  ed25519Key: CryptoKey;
  ownerKey: CryptoKey;
  aliasRoot: CryptoKey;
  sealedSeed: SealedSeed;
  sealedMlDsaSeed: SealedSeed;
  publicKey: Uint8Array<ArrayBuffer>;
};

export type UserKeys = StoredKeys & { decryptionKey: Key; signingKey: SigningKey };

const hasKem = () => cryptoSupports('generateKey', KEM);

let suite: Promise<CipherSuite> | null = null;

export function getSuite(): Promise<CipherSuite> {
  suite ??= (async () => {
    const hpke = await import('hpke');
    const kem = hasKem() ? hpke.KEM_MLKEM768_X25519 : (await import('@panva/hpke-noble')).KEM_MLKEM768_X25519;
    return new hpke.CipherSuite(kem, hpke.KDF_HKDF_SHA256, hpke.AEAD_AES_256_GCM);
  })();
  return suite;
}

type KeySeeds = { signing: SigningSeeds; encryption: Uint8Array<ArrayBuffer> };

const deriveSeeds = async (seed: Uint8Array<ArrayBuffer>): Promise<KeySeeds> => ({
  signing: { ed25519: await hkdf(seed, SIGNING_INFO), mlDsa: await hkdf(seed, ML_DSA_INFO) },
  encryption: await hkdf(seed, ENCRYPTION_INFO),
});

async function publicKeyOf(seeds: KeySeeds): Promise<Uint8Array<ArrayBuffer>> {
  const { ml_kem768_x25519 } = await import('@noble/post-quantum/hybrid.js');
  return concat(Uint8Array.of(KEY_VERSION), ml_kem768_x25519.keygen(seeds.encryption).publicKey, await signingPublicKey(seeds.signing));
}

export function splitPublicKey(publicKey: Uint8Array<ArrayBuffer>) {
  const signingAt = 1 + ENCRYPTION_KEY_LENGTH;
  if (publicKey[0] !== KEY_VERSION || publicKey.length !== PUBLIC_KEY_LENGTH) throw new Error('Unknown kind of public key');
  return { encryption: publicKey.slice(1, signingAt), signing: publicKey.slice(signingAt) };
}

export async function userPublicKey(seed: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return publicKeyOf(await deriveSeeds(seed));
}

export async function openUserKeys(seed: Uint8Array<ArrayBuffer>, userId: string): Promise<UserKeys> {
  const seeds = await deriveSeeds(seed);
  const signingKey = await openSigningKey(seeds.signing);
  if (signingKey.ed25519 instanceof Uint8Array) throw new Error(UNSUPPORTED);

  return {
    userId,
    ed25519Key: signingKey.ed25519,
    ownerKey: await crypto.subtle.importKey('raw', await hkdf(seed, OWNER_INFO), 'AES-GCM', false, ['encrypt', 'decrypt']),
    aliasRoot: await importSecret(await hkdf(seed, ALIAS_ROOT_INFO)),
    sealedSeed: await sealSeed(seeds.encryption, hasKem()),
    sealedMlDsaSeed: await sealSeed(seeds.signing.mlDsa, hasMlDsa()),
    publicKey: await publicKeyOf(seeds),
    decryptionKey: await openDecryptionKey(seeds.encryption),
    signingKey,
  };
}

const openDecryptionKey = async (seed: Uint8Array<ArrayBuffer>): Promise<Key> => (await getSuite()).DeserializePrivateKey(seed);

const deriveAliasSeeds = async (aliasRoot: CryptoKey, alias: string): Promise<KeySeeds> =>
  deriveSeeds(await deriveSecret(aliasRoot, `${ALIAS_INFO}${alias.toLowerCase()}`));

export const openAliasDecryptionKey = async (aliasRoot: CryptoKey, alias: string): Promise<Key> =>
  openDecryptionKey((await deriveAliasSeeds(aliasRoot, alias)).encryption);

export type AliasSender = { publicKey: Uint8Array<ArrayBuffer>; signingKey: SigningKey };

export async function openAliasSender(aliasRoot: CryptoKey, alias: string): Promise<AliasSender> {
  const seeds = await deriveAliasSeeds(aliasRoot, alias);
  return { publicKey: await publicKeyOf(seeds), signingKey: await openSigningKey(seeds.signing) };
}

// Stops a wrapped key from being passed off as between other people
const shareContext = (owner: Uint8Array<ArrayBuffer>, recipient: Uint8Array<ArrayBuffer>, label: string) => concat(new TextEncoder().encode(label), owner, recipient);

// Signed because anyone can encrypt something for a public key
export async function wrapFor(keys: UserKeys, user: PasswordUser, itemKey: Uint8Array<ArrayBuffer>, label = SHARE_PREFIX): Promise<string> {
  const recipient = fromBase64(user.publicKey);
  const suite = await getSuite();
  const encryptionKey = await suite.DeserializePublicKey(splitPublicKey(recipient).encryption);

  const context = shareContext(keys.publicKey, recipient, label);
  const { encapsulatedSecret, ciphertext } = await suite.Seal(encryptionKey, itemKey, { info: context });
  const message = concat(Uint8Array.of(KEY_VERSION), encapsulatedSecret, ciphertext);
  return toBase64(concat(message, await sign(keys.signingKey, concat(context, message))));
}

export async function unwrapFrom(keys: UserKeys, owner: PasswordUser, wrappedKey: string, label = SHARE_PREFIX): Promise<Uint8Array<ArrayBuffer>> {
  const ownerPublicKey = fromBase64(owner.publicKey);
  const context = shareContext(ownerPublicKey, keys.publicKey, label);
  const data = fromBase64(wrappedKey);
  if (data[0] !== KEY_VERSION) throw new Error(`${owner.username} has to share this again`);
  const message = data.slice(0, -SIGNATURE_LENGTH);
  if (!await verify(splitPublicKey(ownerPublicKey).signing, data.slice(-SIGNATURE_LENGTH), concat(context, message))) {
    throw new Error(`This wasn't shared by ${owner.username}, the signature is wrong`);
  }

  const suite = await getSuite();
  const secretEnd = 1 + SECRET_LENGTH;
  return new Uint8Array(await suite.Open(keys.decryptionKey, message.slice(1, secretEnd), message.slice(secretEnd), { info: context }));
}

export type Approval = { id: string; username: string; keyHash: string };

export const approval = async ({ id, username, publicKey }: PasswordUser): Promise<Approval> => ({ id, username, keyHash: await hashKey(publicKey) });

// The server says who has access but only approved people get the next key
export async function verifyApproved(approved: Approval[], user: PasswordUser): Promise<void> {
  const keyHash = await hashKey(user.publicKey);
  if (!approved.some((a) => a.id === user.id && a.username === user.username && a.keyHash === keyHash)) {
    throw new Error(`The server says this is shared with ${user.username}, but you didn't approve that or their key has changed. Nothing was changed`);
  }
}

export const addApproval = async (approved: Approval[], user: PasswordUser): Promise<Approval[]> =>
  [...approved.filter(({ id }) => id !== user.id), await approval(user)];

export const stillApproved = (approved: Approval[], members: PasswordUser[]): Promise<Approval[]> => Promise.all(members.map(async (user) => {
  await verifyApproved(approved, user);
  return approval(user);
}));

// chromium saves these as null and says nothing so we keep the sealed seeds
async function sealSeed(seed: Uint8Array<ArrayBuffer>, native: boolean): Promise<SealedSeed> {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', native ? 'unwrapKey' : 'decrypt'],
  );
  const iv = randomBytes(12);
  return { key, iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, seed)) };
}

// Goes by the stored key because the browser could have been updated since
async function unsealSeed<T>(
  { key, iv, data }: SealedSeed,
  unwrap: (data: Uint8Array<ArrayBuffer>, key: CryptoKey, algorithm: AesGcmParams) => Promise<T>,
  fallback: (seed: Uint8Array<ArrayBuffer>) => Promise<T>,
): Promise<T> {
  const algorithm = { name: 'AES-GCM', iv };
  if (key.usages.includes('unwrapKey')) return unwrap(data, key, algorithm);
  return fallback(new Uint8Array(await crypto.subtle.decrypt(algorithm, key, data)));
}

const unwrapDecryptionKey = (data: Uint8Array<ArrayBuffer>, key: CryptoKey, algorithm: AesGcmParams): Promise<Key> =>
  crypto.subtle.unwrapKey('raw-seed' as 'raw', data, key, algorithm, KEM, false, ['decapsulateBits' as KeyUsage]);

const openSealedKey = (sealed: SealedSeed): Promise<Key> => unsealSeed(sealed, unwrapDecryptionKey, openDecryptionKey);

const DATABASE = 'alo-vault';
const STORE = 'keys';
const ENTRY = 'vault';

export async function withVaultStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

let current: UserKeys | null = null;

const TAB = 'alo-vault-tab';
const LAST_USED = 'alo-vault-used';
export const IS_HOME_SCREEN = !!(globalThis.navigator as { standalone?: boolean })?.standalone; // TODO remove once applestore added, iOS sets this on sites opened from the home screen
export const IS_APP = !!process.env.NEXT_PUBLIC_IS_APP || IS_HOME_SCREEN; // TODO remove once applestore added, only the env stays
const autoLockMs = () => (IS_APP ? getAppLockDays() * 24 * 60 : 15) * 60 * 1000;

// IndexedDB outlives the browser but this lock goes with the last tab
function holdTab() {
  navigator.locks?.request(TAB, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {});
}

function markTab() {
  if (sessionStorage.getItem(TAB)) return;
  sessionStorage.setItem(TAB, '1');
  holdTab();
}

if (typeof window !== 'undefined') {
  try { if (sessionStorage.getItem(TAB)) holdTab(); } catch {}
}

async function isStillOpen(): Promise<boolean> {
  if (IS_APP || sessionStorage.getItem(TAB)) return true;
  const { held } = await navigator.locks.query();
  return !!held?.some((lock) => lock.name === TAB);
}

export const touchUserKeys = () => localStorage.setItem(LAST_USED, String(Date.now()));

export const areUserKeysIdle = () => Date.now() - Number(localStorage.getItem(LAST_USED) ?? 0) >= autoLockMs();

export const keepUserKeys = () => { if (!areUserKeysIdle()) touchUserKeys() };

export const hasUserKeys = (userId: string) => current?.userId === userId && !areUserKeysIdle();

function forgetUserKeys() {
  current = null;
  forgetTwoFactorProof();
  localStorage.removeItem(LAST_USED);
}

export const isLockedElsewhere = ({ key, newValue }: StorageEvent) => key === LAST_USED && newValue === null;

// bundlers swear workers have a window, they don't
globalThis.window?.addEventListener('storage', (event) => {
  if (!isLockedElsewhere(event)) return;
  current = null;
  forgetTwoFactorProof();
});

export async function saveUserKeys(keys: UserKeys): Promise<void> {
  current = keys;
  touchUserKeys();
  markTab();
  await storeUserKeys();
}

export async function storeUserKeys(): Promise<void> {
  const proof = twoFactorProof();
  if (proof) saveTwoFactorProof(proof);
  if (getPasswordsStorageMode() === 'memory') {
    await withVaultStore('readwrite', (store) => store.clear());
  } else if (current) {
    const { userId, ed25519Key, ownerKey, aliasRoot, sealedSeed, sealedMlDsaSeed, publicKey } = current;
    const stored: StoredKeys = { userId, ed25519Key, ownerKey, aliasRoot, sealedSeed, sealedMlDsaSeed, publicKey };
    await withVaultStore('readwrite', (store) => store.put(stored, ENTRY));
  }
}

async function dropOldKeys(): Promise<boolean> {
  if (!areUserKeysIdle() && (current || await isStillOpen())) return false;
  await clearUserKeys();
  return true;
}

// Only by time because a refreshing tab looks closed to the others
export async function dropIdleKeys(): Promise<void> {
  if ((current || localStorage.getItem(LAST_USED)) && areUserKeysIdle()) await clearUserKeys();
}

export const postQuantumSupport = () => ({ encryption: hasKem(), signing: hasMlDsa() });

export async function savedKeysHidden(): Promise<boolean | null> {
  await dropIdleKeys();
  const stored = await withVaultStore<StoredKeys | undefined>('readonly', (store) => store.get(ENTRY));
  if (!stored) return null;
  return [stored.sealedSeed, stored.sealedMlDsaSeed].every(({ key }) => key.usages.includes('unwrapKey'));
}

export async function loadUserKeys(userId: string): Promise<UserKeys | null> {
  if (await dropOldKeys()) return null;
  if (current) return current.userId === userId ? current : null;
  if (getPasswordsStorageMode() === 'memory') return null;
  const stored = await withVaultStore<StoredKeys | undefined>('readonly', (store) => store.get(ENTRY));
  // Keys saved before aliases had their own need one more unlock
  if (!stored?.aliasRoot || stored.userId !== userId) return null;
  markTab();
  current = {
    ...stored,
    decryptionKey: await openSealedKey(stored.sealedSeed),
    signingKey: {
      ed25519: stored.ed25519Key,
      mlDsa: await unsealSeed(stored.sealedMlDsaSeed, unwrapMlDsaKey, openNobleMlDsaKey),
    },
  };
  return current;
}

// Guests run this too so the paid file codes stay
const KEPT = /^(d2-theme|alo-theme|alone_|watermark_|folderKeys$|key_settings_|e2ee_key_storage_mode$|passwords_key_storage_mode$)/;

export async function clearVault(): Promise<void> {
  forgetUserKeys();
  navigator.serviceWorker?.getRegistration().then((worker) => worker?.unregister()); // TODO remove once applestore added
  globalThis.caches?.delete('push'); // TODO remove once applestore added
  for (const storage of [localStorage, sessionStorage]) {
    Object.keys(storage).filter((key) => !KEPT.test(key)).forEach((key) => storage.removeItem(key));
  }
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function clearUserKeys(): Promise<void> {
  forgetUserKeys();
  await withVaultStore('readwrite', (store) => store.delete(ENTRY));
}
