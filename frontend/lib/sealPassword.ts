// So nothing between the browser and our server can read them
import { API_ROOT } from './config';

const PUBLIC_KEY = process.env.NEXT_PUBLIC_PASSWORD_PUBLIC_KEY || '';
const FIELDS = ['password', 'currentPassword', 'newPassword', 'oldPassword', 'chatPassword', 'mailPassword'];

const b64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let serverKey: Promise<CryptoKey> | null = null;

async function sealPassword(password: string, nonce: string): Promise<string> {
  serverKey ??= crypto.subtle.importKey(
    'raw', Uint8Array.from(atob(PUBLIC_KEY), c => c.charCodeAt(0)), { name: 'ECDH', namedCurve: 'P-256' }, false, [],
  );
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await serverKey }, ephemeral.privateKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('alo.ne password v1') },
    hkdfKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode(JSON.stringify({ p: password, n: nonce })),
  );
  const epk = await crypto.subtle.exportKey('raw', ephemeral.publicKey);
  return `v1.${b64url(epk)}.${b64url(iv.buffer)}.${b64url(sealed)}`;
}

export async function sealRequest(init: RequestInit | undefined, fetcher: typeof fetch): Promise<RequestInit | undefined> {
  if (!PUBLIC_KEY || typeof init?.body !== 'string' || !init.body.startsWith('{')) return init;

  let body: Record<string, unknown>;
  try { body = JSON.parse(init.body); } catch { return init; }
  const fields = FIELDS.filter(field => typeof body[field] === 'string' && body[field] && !(body[field] as string).startsWith('v1.'));
  if (fields.length === 0) return init;

  const resp = await fetcher(`${API_ROOT}/password-nonce`, { cache: 'no-store' });
  const { nonce } = await resp.json();
  if (!nonce) throw new Error('Could not secure the password, try again');
  for (const field of fields) body[field] = await sealPassword(body[field] as string, nonce);
  return { ...init, body: JSON.stringify(body) };
}
