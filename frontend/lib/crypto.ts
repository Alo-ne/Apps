export const fromHexString = (hexString: string): Uint8Array<ArrayBuffer> =>
    Uint8Array.from(hexString?.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []) as Uint8Array<ArrayBuffer>;

export const toHexString = (bytes: Uint8Array<ArrayBuffer>) =>
    bytes.reduce((str, byte) => str + byte.toString(16).padStart(2, "0"), "");

export async function decryptFile(nonceHex: string, keyHex: string, encryptedData: Blob) {
    const nonce = fromHexString(nonceHex);
    const rawKey = fromHexString(keyHex);

    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", true, [
        "encrypt",
        "decrypt",
    ]);

    const data = new Uint8Array(
        await crypto.subtle.decrypt(
            {
                name: "AES-GCM",
                iv: nonce,
                tagLength: 128,
            },
            key,
            new Uint8Array(await encryptedData.arrayBuffer()) as Uint8Array<ArrayBuffer>
        )
    ) as Uint8Array<ArrayBuffer>;

    return data;
}

const GCM_TAG_SIZE = 16;

// Chunk iv is 8 random bytes then the chunk number
export async function createChunkedEncryptor(chunkSize: number, fileKey?: string) {
    const [, savedNonce, savedKey] = fileKey?.split(":") ?? [];
    const baseNonce = savedNonce ? fromHexString(savedNonce) as Uint8Array<ArrayBuffer> : crypto.getRandomValues(new Uint8Array(8));

    const key = savedKey
        ? await crypto.subtle.importKey("raw", fromHexString(savedKey) as Uint8Array<ArrayBuffer>, "AES-GCM", true, ["encrypt", "decrypt"])
        : await window.crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            true,
            ["encrypt", "decrypt"]
        );

    const exportedKey = await window.crypto.subtle.exportKey("raw", key);

    return {
        nonceHex: toHexString(baseNonce),
        keyHex: toHexString(new Uint8Array(exportedKey) as Uint8Array<ArrayBuffer>),
        chunkSize,

        deriveNonce(chunkIndex: number): Uint8Array<ArrayBuffer> {
            const iv = new Uint8Array(12) as Uint8Array<ArrayBuffer>;
            iv.set(baseNonce);
            new DataView(iv.buffer).setUint32(8, chunkIndex, false);
            return iv;
        },

        async encryptChunk(plaintext: Uint8Array<ArrayBuffer>, chunkIndex: number): Promise<Uint8Array<ArrayBuffer>> {
            return new Uint8Array(
                await crypto.subtle.encrypt(
                    { name: "AES-GCM", iv: this.deriveNonce(chunkIndex), tagLength: 128 },
                    key,
                    plaintext
                )
            ) as Uint8Array<ArrayBuffer>;
        },
    };
}

async function decryptChunks(
    baseNonce: Uint8Array<ArrayBuffer>,
    keyHex: string,
    encryptedData: Blob,
    plainChunkSize: number
): Promise<Uint8Array<ArrayBuffer>> {
    const rawKey = fromHexString(keyHex);

    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", true, [
        "encrypt",
        "decrypt",
    ]);

    const encChunkSize = plainChunkSize + GCM_TAG_SIZE;
    const totalEncSize = encryptedData.size;
    const numChunks = Math.ceil(totalEncSize / encChunkSize);

    const plaintextParts: Uint8Array<ArrayBuffer>[] = [];

    for (let i = 0; i < numChunks; i++) {
        const start = i * encChunkSize;
        const end = Math.min(start + encChunkSize, totalEncSize);
        const slice = encryptedData.slice(start, end);
        const ciphertext = new Uint8Array(await slice.arrayBuffer()) as Uint8Array<ArrayBuffer>;

        const iv = new Uint8Array(12) as Uint8Array<ArrayBuffer>;
        iv.set(baseNonce);
        new DataView(iv.buffer).setUint32(8, i, false);

        const plaintext = new Uint8Array(
            await crypto.subtle.decrypt(
                { name: "AES-GCM", iv, tagLength: 128 },
                key,
                ciphertext
            )
        ) as Uint8Array<ArrayBuffer>;
        plaintextParts.push(plaintext);
    }

    const totalSize = plaintextParts.reduce((sum, p) => sum + p.length, 0);
    const result = new Uint8Array(totalSize) as Uint8Array<ArrayBuffer>;
    let offset = 0;
    for (const part of plaintextParts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

export function decryptFileChunked(baseNonceHex: string, keyHex: string, encryptedData: Blob, plainChunkSize: number) {
    return decryptChunks(fromHexString(baseNonceHex), keyHex, encryptedData, plainChunkSize);
}

export async function generateFolderKey(): Promise<{ key: CryptoKey; keyHex: string }> {
    const key = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt"]
    );
    const exported = await crypto.subtle.exportKey("raw", key);
    const keyHex = toHexString(new Uint8Array(exported) as Uint8Array<ArrayBuffer>);
    return { key, keyHex };
}

export async function deriveFolderFileNonce(
    folderKeyHex: string,
    fileId: string
): Promise<Uint8Array<ArrayBuffer>> {
    const rawKey = fromHexString(folderKeyHex);

    const hkdfKey = await crypto.subtle.importKey(
        "raw",
        rawKey,
        "HKDF",
        false,
        ["deriveBits"]
    );

    const salt = new TextEncoder().encode(fileId);
    const info = new TextEncoder().encode("alo-e2ee-file-v1");

    const derived = await crypto.subtle.deriveBits(
        {
            name: "HKDF",
            hash: "SHA-256",
            salt,
            info,
        },
        hkdfKey,
        64
    );

    return new Uint8Array(derived) as Uint8Array<ArrayBuffer>;
}

export async function decryptFolderFile(fileId: string, folderKeyHex: string, encryptedData: Blob, plainChunkSize: number) {
    return decryptChunks(await deriveFolderFileNonce(folderKeyHex, fileId), folderKeyHex, encryptedData, plainChunkSize);
}

// Version then salt, iv and ciphertext. No version means 100k iterations
const WRAP_VERSION_02 = "02";
const PBKDF2_ITERATIONS_V1 = 100_000;
const PBKDF2_ITERATIONS_V2 = 600_000;

export async function wrapFolderKey(
    folderKeyHex: string,
    userSecret: string
): Promise<string> {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16)) as Uint8Array<ArrayBuffer>;

    const baseKey = await crypto.subtle.importKey(
        "raw",
        enc.encode(userSecret),
        "PBKDF2",
        false,
        ["deriveKey"]
    );

    const wrappingKey = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS_V2, hash: "SHA-256" },
        baseKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );

    const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
    const folderKeyBytes = fromHexString(folderKeyHex);

    const encrypted = new Uint8Array(
        await crypto.subtle.encrypt(
            { name: "AES-GCM", iv, tagLength: 128 },
            wrappingKey,
            folderKeyBytes
        )
    ) as Uint8Array<ArrayBuffer>;

    const wrapped = new Uint8Array(salt.length + iv.length + encrypted.length) as Uint8Array<ArrayBuffer>;
    wrapped.set(salt, 0);
    wrapped.set(iv, salt.length);
    wrapped.set(encrypted, salt.length + iv.length);

    return WRAP_VERSION_02 + toHexString(wrapped);
}

export async function unwrapFolderKey(
    wrappedHex: string,
    userSecret: string
): Promise<string> {
    let payloadHex: string;
    let iterations: number;

    if (wrappedHex.startsWith(WRAP_VERSION_02)) {
        payloadHex = wrappedHex.slice(WRAP_VERSION_02.length);
        iterations = PBKDF2_ITERATIONS_V2;
    } else {
        payloadHex = wrappedHex;
        iterations = PBKDF2_ITERATIONS_V1;
    }

    const enc = new TextEncoder();
    const wrapped = fromHexString(payloadHex);

    const salt = wrapped.slice(0, 16) as Uint8Array<ArrayBuffer>;
    const iv = wrapped.slice(16, 28) as Uint8Array<ArrayBuffer>;
    const ciphertext = wrapped.slice(28) as Uint8Array<ArrayBuffer>;

    const baseKey = await crypto.subtle.importKey(
        "raw",
        enc.encode(userSecret),
        "PBKDF2",
        false,
        ["deriveKey"]
    );

    const wrappingKey = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
        baseKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );

    const decrypted = new Uint8Array(
        await crypto.subtle.decrypt(
            { name: "AES-GCM", iv, tagLength: 128 },
            wrappingKey,
            ciphertext
        )
    ) as Uint8Array<ArrayBuffer>;

    return toHexString(decrypted);
}

export const toBase64 = (bytes: Uint8Array): string => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
};

export const fromBase64 = (b64: string): Uint8Array<ArrayBuffer> =>
    Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

export const randomBytes = (length: number): Uint8Array<ArrayBuffer> =>
    crypto.getRandomValues(new Uint8Array(length)) as Uint8Array<ArrayBuffer>;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateRecoveryKey(): string {
    const bytes = randomBytes(20);
    let bits = 0;
    let value = 0;
    let out = "";
    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += BASE32[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
    return out.match(/.{1,4}/g)!.join("-");
}

export function normaliseRecoveryKey(input: string): string {
    return input.toUpperCase().replace(/[\s-]/g, "");
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    return toHexString(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)) as Uint8Array<ArrayBuffer>);
}

export async function deriveSubKey(
    keyBytes: Uint8Array<ArrayBuffer>,
    info: string,
    kind: "aes" | "hmac"
): Promise<CryptoKey> {
    const hkdfKey = await crypto.subtle.importKey("raw", keyBytes, "HKDF", false, ["deriveKey"]);
    const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode(info) };
    return kind === "aes"
        ? crypto.subtle.deriveKey(params, hkdfKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
        : crypto.subtle.deriveKey(params, hkdfKey, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
}

export async function hmacHex(key: CryptoKey, text: string): Promise<string> {
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
    return toHexString(new Uint8Array(sig) as Uint8Array<ArrayBuffer>);
}

// Version then iv and ciphertext, aad ties it to where it's stored
export async function sealBlob(key: CryptoKey, plaintext: Uint8Array<ArrayBuffer>, aad: string): Promise<Uint8Array<ArrayBuffer>> {
    const iv = randomBytes(12);
    const sealed = new Uint8Array(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) }, key, plaintext,
    ));
    const out = new Uint8Array(1 + iv.length + sealed.length) as Uint8Array<ArrayBuffer>;
    out[0] = 1;
    out.set(iv, 1);
    out.set(sealed, 13);
    return out;
}

export async function openBlob(key: CryptoKey, data: Uint8Array<ArrayBuffer>, aad: string): Promise<Uint8Array<ArrayBuffer>> {
    if (data[0] !== 1 || data.length < 13 + 16) throw new Error("Unknown blob format");
    const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: data.slice(1, 13), additionalData: new TextEncoder().encode(aad) }, key, data.slice(13),
    );
    return new Uint8Array(plain) as Uint8Array<ArrayBuffer>;
}

export function concat(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(arrays.reduce((length, array) => length + array.length, 0));
  let offset = 0;
  for (const array of arrays) {
    out.set(array, offset);
    offset += array.length;
  }
  return out;
}

// Not in TypeScript's types yet
type Supports = { supports?: (operation: string, algorithm: string) => boolean };
export const cryptoSupports = (operation: string, algorithm: string) =>
  (globalThis.SubtleCrypto as unknown as Supports | undefined)?.supports?.(operation, algorithm) ?? false;

const IV_LENGTH = 12;
const PADDED_SIZES = [1024, 4096, 16384, 32768, 49152, 65508];

const utf8 = (text: string) => new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
export const decode = <T>(bytes: Uint8Array<ArrayBuffer>): T => JSON.parse(new TextDecoder().decode(bytes));

const aesGcm = (iv: Uint8Array<ArrayBuffer>, label?: string): AesGcmParams => ({ name: 'AES-GCM', iv, ...label && { additionalData: utf8(label) } });

// Only Passwords goes without a label or the server could pass anything off as a password
export async function encrypt(key: CryptoKey, plaintext: Uint8Array<ArrayBuffer>, label?: string): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(IV_LENGTH);
  return concat(iv, new Uint8Array(await crypto.subtle.encrypt(aesGcm(iv, label), key, plaintext)));
}

export async function decrypt(key: CryptoKey, data: Uint8Array<ArrayBuffer>, label?: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.decrypt(aesGcm(data.slice(0, IV_LENGTH), label), key, data.slice(IV_LENGTH)));
}

export const importItemKey = (itemKey: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', itemKey, 'AES-GCM', false, ['encrypt', 'decrypt']);

// Padded so the size doesn't give away how long it is
export function encode(contents: unknown, step?: number): Uint8Array<ArrayBuffer> {
  const json = utf8(JSON.stringify(contents));
  const size = step ? Math.ceil(json.length / step) * step : PADDED_SIZES.find((max) => json.length <= max);
  if (!size) throw new Error('This is too much to keep in one item');
  const padded = new Uint8Array(size).fill(0x20);
  padded.set(json);
  return padded;
}

export const hashKey = (publicKey: string) => sha256Hex(fromBase64(publicKey));

export async function fingerprint(publicKey: string): Promise<string> {
  return (await hashKey(publicKey)).slice(0, 32).match(/.{4}/g)!.join(' ');
}
