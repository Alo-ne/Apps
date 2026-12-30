// TODO remove once applestore added
/// <reference lib="webworker" />

import { KEM_MLKEM768_X25519 } from '@panva/hpke-noble';
import { AEAD_AES_256_GCM, CipherSuite, KDF_HKDF_SHA256 } from 'hpke';
import { API_ROOT } from './config';
import { fromBase64, toBase64 } from './crypto';

type PushState = { seed: string; request: { phoneKey: string; pushUrl: string; next: number } };

// The private half stays on the mail servers
const PUSH_KEY = 'BIJc99dvxswNAHd0anTwPSY_Vun1abnB_WkviScDrB3yEDnoFWjEDt3JLkSfaDDBlhaBapmH0A3lIGPZnz1-alM';
const SECRET_LENGTH = 1120;
const SLOT_LENGTH = SECRET_LENGTH + 256 + 16;
const suite = new CipherSuite(KEM_MLKEM768_X25519, KDF_HKDF_SHA256, AEAD_AES_256_GCM);
const info = new TextEncoder().encode('alo.ne mail notice v1');

// TODO remove once applestore added
async function post(path: string, token?: string, body?: object) {
  const response = await fetch(`${API_ROOT}/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  // Signed out from another device
  if (!token && response.status === 401) await Promise.all([caches.delete('push'), (self as unknown as ServiceWorkerGlobalScope).registration.unregister()]);
  return response.json();
}

// TODO remove once applestore added
export async function getNotices(saved?: PushState): Promise<string[]> {
  const store = await caches.open('push');
  const { seed, request }: PushState = saved ?? await (await store.match('/push'))!.json();
  const { accessToken } = await post('refresh-token');
  const { emails, next } = await post('webmail/new', accessToken, request);
  const key = await suite.DeserializePrivateKey(fromBase64(seed));
  const notices: string[] = [];
  for (const { notice } of emails) {
    const slots = fromBase64(atob(notice).replace(/^.*?:|\s/g, ''));
    for (let at = 0; at < slots.length; at += SLOT_LENGTH) {
      const opened = await suite.Open(key, slots.slice(at, at + SECRET_LENGTH), slots.slice(at + SECRET_LENGTH, at + SLOT_LENGTH), { info }).catch(() => null);
      if (opened) notices.push(new TextDecoder().decode(opened).replace(/\0+$/, ''));
    }
  }
  await store.put('/push', Response.json({ seed, request: { ...request, next } }));
  return notices;
}

// TODO remove once applestore added
// iOS only asks after a tap
export async function enablePush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Turn on notifications for AloneMail in Settings');
  await navigator.serviceWorker.register('/push.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const { endpoint } = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUSH_KEY });
  const { privateKey, publicKey } = await suite.GenerateKeyPair(true);
  const phoneKey = toBase64(await suite.SerializePublicKey(publicKey));
  await getNotices({ seed: toBase64(await suite.SerializePrivateKey(privateKey)), request: { phoneKey, pushUrl: endpoint, next: 0 } });
}
