import { argon2id } from '@noble/hashes/argon2.js';

type Request = { password: Uint8Array; salt: Uint8Array; settings: { m: number; t: number; p: number; dkLen: number } };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (result: Uint8Array) => void;
};

scope.onmessage = ({ data: { password, salt, settings } }) => scope.postMessage(argon2id(password, salt, settings));
