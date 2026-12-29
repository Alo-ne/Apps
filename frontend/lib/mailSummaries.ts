// don't import this in the worker, bundlers loop forever on it
import { openSummaries, type OpenedSummary, type SummaryRequest, type SummaryResponse } from './openSummaries';
import type { MailKeys } from './mailSeal';
import type { UserKeys } from './userKeys';

type Bytes = Uint8Array<ArrayBuffer>;

const MAIN_THREAD_BATCH = 5;
const WORKER_START_MS = 5000;

async function openOnMainThread(keys: MailKeys, mailbox: string, parts: Bytes[]): Promise<OpenedSummary[]> {
  const opened: OpenedSummary[] = [];
  for (let i = 0; i < parts.length; i += MAIN_THREAD_BATCH) {
    opened.push(...await openSummaries(keys, mailbox, parts.slice(i, i + MAIN_THREAD_BATCH)));
    await new Promise((resolve) => setTimeout(resolve));
  }
  return opened;
}

type SummaryOpener = { open: (parts: Bytes[]) => Promise<OpenedSummary[]>; close: () => void };

export function createSummaryOpener({ aliasRoot }: UserKeys, mailbox: string): SummaryOpener {
  let started = () => {};
  const start = new Promise<void>((resolve) => { started = resolve; });
  const waiting = new Map<number, { resolve: (opened: OpenedSummary[]) => void; reject: (error: Error) => void }>();
  let worker: Worker | null = null;
  let nextId = 0;

  const stop = () => {
    worker?.terminate();
    worker = null;
    started();
    waiting.forEach(({ reject }) => reject(new Error('The mail worker stopped')));
    waiting.clear();
  };

  try {
    worker = new Worker(new URL('./mailSummaries.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = stop;
    // workers like to die quietly
    const timer = setTimeout(stop, WORKER_START_MS);
    worker.onmessage = ({ data }: MessageEvent<SummaryResponse>) => {
      if ('ready' in data) {
        clearTimeout(timer);
        worker?.postMessage({ aliasRoot, mailbox } satisfies SummaryRequest);
        return started();
      }
      if ('failed' in data) return stop();
      waiting.get(data.id)?.resolve(data.opened);
      waiting.delete(data.id);
    };
  } catch {
    worker = null;
    started();
  }

  let closed = false;
  return {
    async open(parts) {
      if (!parts.length) return [];
      await start;
      try {
        return await new Promise<OpenedSummary[]>((resolve, reject) => {
          if (!worker) throw new Error('Workers are blocked');
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          worker.postMessage({ id, parts } satisfies SummaryRequest);
        });
      } catch {
        if (closed) throw new Error('Webmail is locked');
        return openOnMainThread({ aliasRoot }, mailbox, parts);
      }
    },
    close() {
      closed = true;
      stop();
    },
  };
}
