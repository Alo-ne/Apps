import type { Email } from './types';

export const withoutPlusTag = (address: string) => address.trim().toLowerCase().replace(/\+[^@]*(?=@)/, '');

export const sameAddress = (a = '', b = '') => withoutPlusTag(a) === withoutPlusTag(b);

// An alias wins or the reply gives away the main address
export function myAddressOf(email: Email, mailbox: string, aliases: string[]): string | undefined {
  const listed = email.folder === 'sent' || email.folder === 'drafts'
    ? [email.from.address]
    : [email.originalTo, ...email.to.map(({ address }) => address), ...(email.cc ?? []).map(({ address }) => address), email.from.address];
  for (const address of listed) {
    const alias = aliases.find((own) => sameAddress(own, address));
    if (alias) return alias;
  }
  return listed.some((address) => sameAddress(mailbox, address)) ? mailbox : undefined;
}

export const isAbout = ({ originalTo, to, cc = [], from }: Email, address: string) =>
  [originalTo, from.address, ...[...to, ...cc].map((listed) => listed.address)].some((listed) => sameAddress(listed, address));

const COLORS = ['#e5698b', '#d9822b', '#c2a12c', '#5aa84f', '#2fa39a', '#3f93d8', '#8b7cf0', '#c668cf'];

export function colorOf(address: string): string {
  let sum = 0;
  for (const char of address.toLowerCase()) sum = (sum * 31 + char.charCodeAt(0)) % 65521;
  return COLORS[sum % COLORS.length];
}
