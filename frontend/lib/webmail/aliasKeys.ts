import { concat, toBase64 } from '../crypto';
import { sign } from '../signatures';
import { openAliasSender, type AliasSender, type UserKeys } from '../userKeys';
import { webmailRequest } from './api';

type Bytes = Uint8Array<ArrayBuffer>;
type ListedKey = { address: string; publicKey: string | null };

// Must match the server
const SIGNATURE_PREFIX = 'alo.ne alias keys v1:';
const KEYS_PER_REQUEST = 50;

export class AliasKeyError extends Error {}

export type AliasKeys = {
  ownKey: (alias: string) => Promise<Bytes | undefined>;
  senderFor: (alias: string) => Promise<AliasSender | undefined>;
  publishAll: (requireOpen: () => void) => Promise<void>;
};

const utf8 = (text: string) => new TextEncoder().encode(text) as Bytes;

export async function signAddressKeys(keys: UserKeys, addresses: { address: string; publicKey: Bytes }[]): Promise<string> {
  const message = concat(utf8(SIGNATURE_PREFIX), ...addresses.flatMap(({ address, publicKey }) => [utf8(`${address}\n`), publicKey]));
  return toBase64(await sign(keys.signingKey, message));
}

const mailboxSenders = new WeakMap<CryptoKey, Map<string, Promise<AliasSender>>>();

// The main address gets its own key too so it can't be matched to the account
export function mailboxSenderOf(keys: UserKeys, address: string): Promise<AliasSender> {
  const opened = mailboxSenders.get(keys.aliasRoot) ?? new Map<string, Promise<AliasSender>>();
  mailboxSenders.set(keys.aliasRoot, opened);
  const lower = address.toLowerCase();
  const sender = opened.get(lower) ?? openAliasSender(keys.aliasRoot, lower);
  opened.set(lower, sender);
  return sender;
}

export function openAliasKeys(keys: UserKeys): AliasKeys {
  let listing: Promise<Map<string, string | null>> | null = null;

  async function load() {
    const { keys: listed }: { keys: ListedKey[] } = await (await webmailRequest('/webmail/alias-keys')).json();
    return new Map(listed.map(({ address, publicKey }) => [address, publicKey]));
  }

  function list(refresh = false) {
    if (refresh) listing = null;
    return listing ??= load().catch((error) => { listing = null; throw error; });
  }

  async function open(alias: string, published: string | null): Promise<AliasSender> {
    const own = await openAliasSender(keys.aliasRoot, alias);
    if (published && published !== toBase64(own.publicKey)) {
      throw new AliasKeyError(`The mail server has a different key for ${alias} than this browser does. Don't use it for anything private, and contact support`);
    }
    return own;
  }

  async function publish(aliases: { address: string; publicKey: Bytes }[]): Promise<void> {
    const published = aliases.map(({ address, publicKey }) => ({ address, publicKey: toBase64(publicKey) }));
    const signature = await signAddressKeys(keys, aliases);
    await webmailRequest('/webmail/alias-keys', { method: 'POST', body: JSON.stringify({ keys: published, signature }) });
    const listed = await list();
    published.forEach(({ address, publicKey }) => listed.set(address, publicKey));
  }

  return {
    async ownKey(alias) {
      const published = (await list()).get(alias);
      return published ? (await open(alias, published)).publicKey : undefined;
    },

    async senderFor(alias) {
      const listed = (await list()).has(alias) ? await list() : await list(true);
      const published = listed.get(alias);
      if (published === undefined) return undefined;
      const own = await open(alias, published);
      if (!published) await publish([{ address: alias, publicKey: own.publicKey }]);
      return own;
    },

    async publishAll(requireOpen) {
      const missing: { address: string; publicKey: Bytes }[] = [];
      let changed: unknown;
      for (const [address, published] of [...await list(true)]) {
        requireOpen();
        try {
          const { publicKey } = await open(address, published);
          if (!published) missing.push({ address, publicKey });
        } catch (error) {
          changed ??= error;
        }
        // Each key takes a few milliseconds and some people have hundreds
        await new Promise((resolve) => setTimeout(resolve));
      }
      for (let i = 0; i < missing.length; i += KEYS_PER_REQUEST) await publish(missing.slice(i, i + KEYS_PER_REQUEST));
      if (changed) throw changed;
    },
  };
}
