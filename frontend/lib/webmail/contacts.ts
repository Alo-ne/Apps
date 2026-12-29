import { decode, decrypt, encode, encrypt, fromBase64, hashKey, toBase64 } from '../crypto';
import type { UserKeys } from '../userKeys';
import { WebmailError, webmailRequest } from './api';

type Bytes = Uint8Array<ArrayBuffer>;
type ContactList = { version: number; keys: Record<string, string> };

const LABEL = 'alo.ne mail contacts v1';
const PADDING_STEP = 4096;
const MAX_CONTACTS = 2000;

export type Contacts = {
  hashOf: (address: string) => Promise<string | undefined>;
  remember: (contacts: { address: string; publicKey: Bytes }[]) => Promise<void>;
  forget: (address: string) => Promise<void>;
};

export const hashOfKey = (publicKey: Bytes) => hashKey(toBase64(publicKey));

export function openContacts(keys: UserKeys): Contacts {
  const copyKey = `mail_contacts_${keys.userId}`;
  let loading: Promise<ContactList & { savedVersion: number }> | null = null;

  const open = async (sealed: string) => decode<ContactList>(await decrypt(keys.ownerKey, fromBase64(sealed), LABEL));

  // The server could hold back the newest list so this browser keeps one too
  async function load(): Promise<ContactList & { savedVersion: number }> {
    const { contacts, version } = await (await webmailRequest('/webmail/contacts')).json() as { contacts: string | null; version: number };
    const copy = localStorage.getItem(copyKey);
    const own = copy ? await open(copy).catch(() => null) : null;
    const saved = contacts ? await open(contacts).catch(() => null) : { version: 0, keys: {} };
    if (own && (!saved || own.version > saved.version)) return { ...own, savedVersion: version };
    if (!saved || saved.version !== version) throw new Error("The list of your contacts' keys was changed on our server. Don't send anything private, and contact support");
    if (contacts) localStorage.setItem(copyKey, contacts);
    return { ...saved, savedVersion: version };
  }

  const get = () => loading ??= load().catch((error) => { loading = null; throw error; });

  async function change(apply: (contactKeys: Record<string, string>) => void, retries = 2): Promise<void> {
    const { savedVersion, version, keys: known } = await get();
    const contactKeys = { ...known };
    apply(contactKeys);
    if (JSON.stringify(contactKeys) === JSON.stringify(known)) return;

    const next = { version: Math.max(savedVersion, version) + 1, keys: Object.fromEntries(Object.entries(contactKeys).slice(-MAX_CONTACTS)) };
    const sealed = toBase64(await encrypt(keys.ownerKey, encode(next, PADDING_STEP), LABEL));
    try {
      await webmailRequest('/webmail/contacts', { method: 'PUT', body: JSON.stringify({ contacts: sealed, version: next.version, replaces: savedVersion }) });
    } catch (error) {
      loading = null;
      if (!(error instanceof WebmailError && error.status === 409) || !retries) throw error;
      return change(apply, retries - 1);
    }
    localStorage.setItem(copyKey, sealed);
    loading = Promise.resolve({ ...next, savedVersion: next.version });
  }

  return {
    hashOf: async (address) => (await get()).keys[address],
    async remember(contacts) {
      const hashes = await Promise.all(contacts.map(async ({ address, publicKey }) => [address, await hashOfKey(publicKey)]));
      await change((contactKeys) => { hashes.forEach(([address, hash]) => { contactKeys[address] = hash; }); });
    },
    forget: (address) => change((contactKeys) => { delete contactKeys[address]; }),
  };
}
