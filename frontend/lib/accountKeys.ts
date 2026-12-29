// The password never leaves the browser. One key from it signs logins and one locks the user's other keys
import { concat, fromBase64, randomBytes, toBase64 } from './crypto';
import { openSigningKey, sign, signingPublicKey, type SigningSeeds } from './signatures';

// Changing any of these locks out every existing account
const ARGON2ID = { m: 65_536, t: 3, p: 1, dkLen: 32 };
const LOGIN_INFO = 'alo.ne login key v1';
const LOGIN_ML_DSA_INFO = 'alo.ne login ml-dsa v1';
const WRAP_INFO = 'alo.ne vault wrap v1';
const SEED_AAD = 'alo.ne vault seed v1';
// Must match the server
const LOGIN_KEY_VERSION = 1;
const LOGIN_PREFIX = 'alo.ne login v1:';
const CONFIRM_PREFIX = 'alo.ne confirm v1:';

const utf8 = (text: string) => new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;

const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export type AccountKeys = {
  loginSalt: string;
  loginPublicKey: string;
  publicKey: string;
  wrappedSeed: string;
};

export type LoginChallenge = { legacy: boolean; salt?: string; nonce?: string; error?: string };

export type DerivedKeys = { loginSeeds: SigningSeeds; wrapKey: CryptoKey };

export const importSecret = (secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);

export async function deriveSecret(key: CryptoKey, info: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) }, key, 256,
  ));
}

export const hkdf = async (secret: Uint8Array<ArrayBuffer>, info: string) => deriveSecret(await importSecret(secret), info);

// In a worker or the page freezes for seconds
async function argon2id(password: Uint8Array, salt: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const worker = new Worker(new URL('./argon2.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = () => reject(new Error('Could not check your password, reload the page and try again'));
    worker.postMessage({ password, salt, settings: ARGON2ID });
  }).finally(() => worker.terminate());
}

export async function derivePasswordKeys(password: string, salt: Uint8Array<ArrayBuffer>): Promise<DerivedKeys> {
  // Or the same password typed on another OS gives other keys
  const master = await argon2id(utf8(password.normalize('NFKC')), salt);
  return {
    loginSeeds: { ed25519: await hkdf(master, LOGIN_INFO), mlDsa: await hkdf(master, LOGIN_ML_DSA_INFO) },
    wrapKey: await crypto.subtle.importKey('raw', await hkdf(master, WRAP_INFO), 'AES-GCM', false, ['encrypt', 'decrypt']),
  };
}

async function wrapSeed(wrapKey: CryptoKey, seed: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = randomBytes(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(SEED_AAD) }, wrapKey, seed));
  return toBase64(concat(iv, sealed));
}

export async function unwrapSeed(wrapKey: CryptoKey, wrapped: string): Promise<Uint8Array<ArrayBuffer>> {
  const data = fromBase64(wrapped);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: utf8(SEED_AAD) }, wrapKey, data.slice(12),
  ));
}

// Pass the current seed when changing the password or they lose everything they saved
export async function createAccountKeys(password: string, seed = randomBytes(32)): Promise<{ keys: AccountKeys; wrapKey: CryptoKey }> {
  const salt = randomBytes(16);
  const { loginSeeds, wrapKey } = await derivePasswordKeys(password, salt);
  const { userPublicKey } = await import('./userKeys');
  return {
    wrapKey,
    keys: {
      loginSalt: toBase64(salt),
      loginPublicKey: toBase64(concat(Uint8Array.of(LOGIN_KEY_VERSION), await signingPublicKey(loginSeeds))),
      publicKey: toBase64(await userPublicKey(seed)),
      wrappedSeed: await wrapSeed(wrapKey, seed),
    },
  };
}

// The server lowercases names before checking
async function signNonce(prefix: string, username: string, nonce: string, seeds: SigningSeeds): Promise<Uint8Array> {
  return sign(await openSigningKey(seeds), utf8(`${prefix}${username.toLowerCase()}:${nonce}`));
}

export async function signLogin(username: string, nonce: string, { loginSeeds }: DerivedKeys): Promise<string> {
  return toBase64(await signNonce(LOGIN_PREFIX, username, nonce, loginSeeds));
}

export async function confirmationProof(username: string, nonce: string, { loginSeeds }: DerivedKeys): Promise<string> {
  return `proof.v1.${nonce}.${toBase64Url(await signNonce(CONFIRM_PREFIX, username, nonce, loginSeeds))}`;
}
