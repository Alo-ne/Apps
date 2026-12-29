import { openSummaries, type SummaryRequest, type SummaryResponse } from './openSummaries';

type Scope = {
  onmessage: ((event: MessageEvent<SummaryRequest>) => void) | null;
  postMessage: (response: SummaryResponse) => void;
};
const scope = self as unknown as Scope;

let opening: { aliasRoot: CryptoKey; mailbox: string };

scope.onmessage = async ({ data }) => {
  if ('aliasRoot' in data) {
    opening = data;
    return;
  }
  try {
    scope.postMessage({ id: data.id, opened: await openSummaries(opening, opening.mailbox, data.parts) });
  } catch {
    scope.postMessage({ id: data.id, failed: true });
  }
};
scope.postMessage({ ready: true });
