const EMAIL = /^[^\s@,;<>()[\]\\":]+@[^\s@,;<>()[\]\\":]+\.[^\s@,;<>()[\]\\":]+$/;

export type RecipientError = 'invalid' | 'duplicate';

export function isValidEmailFormat(email: string): boolean {
  return EMAIL.test(email);
}

export function appendRecipient(list: string[], input: string): { list: string[]; error: RecipientError | null } {
  const email = input.trim();
  if (!email) return { list, error: null };
  if (!isValidEmailFormat(email)) return { list, error: 'invalid' };
  if (list.some((existing) => existing.toLowerCase() === email.toLowerCase())) return { list, error: 'duplicate' };
  return { list: [...list, email], error: null };
}
