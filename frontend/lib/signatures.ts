// id-MLDSA65-Ed25519-SHA512 from RFC 10073, one half for quantum computers and one trusted for years
import { concat, cryptoSupports } from './crypto';

type Bytes = Uint8Array<ArrayBuffer>;

const ML_DSA = 'ML-DSA-65';
const ML_DSA_KEY_LENGTH = 1952;
const ML_DSA_SIGNATURE_LENGTH = 3309;

// Must match the server
export const SIGNING_KEY_LENGTH = ML_DSA_KEY_LENGTH + 32;
export const SIGNATURE_LENGTH = ML_DSA_SIGNATURE_LENGTH + 64;
const utf8 = (text: string) => new TextEncoder().encode(text) as Bytes;
const PREFIX = utf8('CompositeAlgorithmSignatures2025');
const LABEL = utf8('COMPSIG-MLDSA65-Ed25519-SHA512');

// Not in TypeScript's types yet
const ML_DSA_PARAMS = { name: ML_DSA, context: LABEL };

export type SigningSeeds = { ed25519: Bytes; mlDsa: Bytes };

// Bytes when the browser doesn't have the algorithm
export type SigningKey = { ed25519: CryptoKey | Bytes; mlDsa: CryptoKey | Uint8Array };

// Browsers without them get JavaScript versions that make the same keys
export const hasMlDsa = () => cryptoSupports('sign', ML_DSA);
const nobleMlDsa = async () => (await import('@noble/post-quantum/ml-dsa.js')).ml_dsa65;
const nobleEd25519 = async () => (await import('@noble/curves/ed25519.js')).ed25519;

export async function signingPublicKey(seeds: SigningSeeds): Promise<Bytes> {
  return concat((await nobleMlDsa()).keygen(seeds.mlDsa).publicKey, (await nobleEd25519()).getPublicKey(seeds.ed25519));
}

export async function openSigningKey(seeds: SigningSeeds): Promise<SigningKey> {
  // WebCrypto only takes an Ed25519 seed with this header from RFC 8410
  const pkcs8 = concat(Uint8Array.of(
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ), seeds.ed25519);
  return {
    ed25519: await crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', false, ['sign']).catch(() => seeds.ed25519),
    mlDsa: hasMlDsa()
      ? await crypto.subtle.importKey('raw-seed' as 'raw', seeds.mlDsa, ML_DSA, false, ['sign'])
      : await openNobleMlDsaKey(seeds.mlDsa),
  };
}

export const openNobleMlDsaKey = async (seed: Bytes): Promise<SigningKey['mlDsa']> => (await nobleMlDsa()).keygen(seed).secretKey;

// The browser makes the key without showing JavaScript the seed
export const unwrapMlDsaKey = (data: Bytes, key: CryptoKey, algorithm: AesGcmParams): Promise<SigningKey['mlDsa']> =>
  crypto.subtle.unwrapKey('raw-seed' as 'raw', data, key, algorithm, ML_DSA, false, ['sign']);

// Names the algorithm so half a signature can't be used on its own, the zero is an empty context
async function compositeMessage(message: Bytes): Promise<Bytes> {
  return concat(PREFIX, LABEL, Uint8Array.of(0), new Uint8Array(await crypto.subtle.digest('SHA-512', message)));
}

export async function sign({ ed25519, mlDsa }: SigningKey, message: Bytes): Promise<Bytes> {
  const representative = await compositeMessage(message);
  return concat(
    mlDsa instanceof Uint8Array
      ? (await nobleMlDsa()).sign(representative, mlDsa, { context: LABEL })
      : new Uint8Array(await crypto.subtle.sign(ML_DSA_PARAMS, mlDsa, representative)),
    ed25519 instanceof Uint8Array
      ? (await nobleEd25519()).sign(representative, ed25519)
      : new Uint8Array(await crypto.subtle.sign('Ed25519', ed25519, representative)),
  );
}

// Both have to be right or breaking the weaker one is enough
export async function verify(publicKey: Bytes, signature: Bytes, message: Bytes): Promise<boolean> {
  if (publicKey.length !== SIGNING_KEY_LENGTH || signature.length !== SIGNATURE_LENGTH) return false;
  const representative = await compositeMessage(message);

  const ed25519Key = await crypto.subtle.importKey('raw', publicKey.slice(ML_DSA_KEY_LENGTH), 'Ed25519', false, ['verify']);
  if (!await crypto.subtle.verify('Ed25519', ed25519Key, signature.slice(ML_DSA_SIGNATURE_LENGTH), representative)) return false;

  const mlDsaPublic = publicKey.slice(0, ML_DSA_KEY_LENGTH);
  const mlDsaSignature = signature.slice(0, ML_DSA_SIGNATURE_LENGTH);
  if (!hasMlDsa()) return (await nobleMlDsa()).verify(mlDsaSignature, representative, mlDsaPublic, { context: LABEL });
  const mlDsaKey = await crypto.subtle.importKey('raw-public' as 'raw', mlDsaPublic, ML_DSA, false, ['verify']);
  return crypto.subtle.verify(ML_DSA_PARAMS, mlDsaKey, mlDsaSignature, representative);
}
