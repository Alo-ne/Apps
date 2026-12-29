import { openSummary, SealedMailError, type MailKeys, type MailSummary } from './mailSeal';

type Bytes = Uint8Array<ArrayBuffer>;

export type OpenedSummary = { summary: MailSummary; problem?: undefined } | { summary?: undefined; problem: string };

export type SummaryRequest = { aliasRoot: CryptoKey; mailbox: string } | { id: number; parts: Bytes[] };
export type SummaryResponse = { ready: true } | { id: number; opened: OpenedSummary[] } | { id: number; failed: true };

export const openSummaries = (keys: MailKeys, mailbox: string, parts: Bytes[]): Promise<OpenedSummary[]> =>
  Promise.all(parts.map((part) => openSummary(keys,mailbox, part).then(
    (summary) => ({ summary }),
    (error) => ({ problem: error instanceof SealedMailError ? error.message : "This email couldn't be opened" }),
  )));
