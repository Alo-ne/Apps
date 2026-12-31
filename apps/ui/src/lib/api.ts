import { Call } from '@wailsio/runtime'
import { fromBase64, toBase64 } from '@/lib/crypto'

const API = 'apps/internal/api.API'
const API_ROOT = '/api/'
const webFetch = window.fetch

window.fetch = async (input, init) => {
  const url = `${input}`
  if (!url.startsWith(API_ROOT)) return webFetch(input, init)
  const request = new Request(url, init)
  const headers = { ...Object.fromEntries(request.headers), 'User-Agent': navigator.userAgent }
  const sent = toBase64(new Uint8Array(await request.arrayBuffer()))
  const { status, body } = await Call.ByName(`${API}.Send`, request.method, url.slice(API_ROOT.length), headers, sent)
  return new Response(body && fromBase64(body), { status })
}

export const getFingerprint = (): Promise<string> => Call.ByName(`${API}.GetFingerprint`)
