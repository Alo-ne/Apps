import { getPasswordsStorageMode } from './keyStorage';

// Must match the server
export const TWO_FACTOR_SERVICES = { passwords: 1, email: 2, ledger: 4, files: 8, chat: 16 } as const;
export type TwoFactorService = keyof typeof TWO_FACTOR_SERVICES;

export const TWO_FACTOR_NEEDED = 'Two-Factor Authentication is enabled. Please provide the TOTP code.';

const PROOF = 'alo-2fa';
let memoryProof: string | null = null;

export function saveTwoFactorProof(token: string) {
  const isStrict = getPasswordsStorageMode() === 'memory';
  memoryProof = isStrict ? token : null;
  if (isStrict) localStorage.removeItem(PROOF);
  else localStorage.setItem(PROOF, token);
}

export function forgetTwoFactorProof() {
  memoryProof = null;
  localStorage.removeItem(PROOF);
}

export function twoFactorProof(): string | null {
  const token = memoryProof ?? localStorage.getItem(PROOF);
  if (!token) return null;
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return exp * 1000 > Date.now() + 60_000 ? token : null;
  } catch {
    return null;
  }
}

export function twoFactorHeader(): Record<string, string> {
  const proof = twoFactorProof();
  return proof ? { 'X-2FA': proof } : {};
}

export const isCodeNeeded = (services: number, service: TwoFactorService) =>
  (services & TWO_FACTOR_SERVICES[service]) !== 0 && !twoFactorProof();
