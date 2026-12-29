export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512'
export type Totp = { secret: string; digits: number; period: number; algorithm: TotpAlgorithm }

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const ALGORITHMS: Record<string, TotpAlgorithm> = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }

function decodeBase32(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(Math.floor(text.length * 5 / 8))
  let value = 0, bits = 0, at = 0
  for (const char of text) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) throw new Error("This isn't a valid setup key")
    value = (value << 5 | index) & 0xfff
    bits += 5
    if (bits >= 8) bytes[at++] = value >> (bits -= 8) & 0xff
  }
  return bytes
}

function checked(totp: Totp): Totp {
  const secret = totp.secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  if (decodeBase32(secret).length < 5) throw new Error('This setup key is too short')
  if (!Number.isInteger(totp.digits) || totp.digits < 6 || totp.digits > 8) throw new Error('Only codes of 6 to 8 digits work')
  if (!Number.isInteger(totp.period) || totp.period < 5 || totp.period > 300) throw new Error('This setup key has a timer we can\'t use')
  return { ...totp, secret }
}

export function parseTotp(input: string): Totp {
  const text = input.trim()
  if (!/^otpauth:/i.test(text)) return checked({ secret: text, digits: 6, period: 30, algorithm: 'SHA-1' })

  const url = new URL(text)
  if (!/^otpauth:\/\/totp\//i.test(text)) throw new Error('Only codes that change by themselves work')
  const algorithm = ALGORITHMS[(url.searchParams.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '')]
  if (!algorithm) throw new Error("This setup key has a type we can't use")
  return checked({
    secret: url.searchParams.get('secret') ?? '',
    digits: Number(url.searchParams.get('digits') ?? 6),
    period: Number(url.searchParams.get('period') ?? 30),
    algorithm,
  })
}

export function totpUri({ secret, digits, period, algorithm }: Totp, name: string): string {
  const params = new URLSearchParams({ secret, algorithm: algorithm.replace('-', ''), digits: String(digits), period: String(period) })
  return `otpauth://totp/${encodeURIComponent(name.toWellFormed())}?${params}`
}

export async function totpCode({ secret, digits, period, algorithm }: Totp, now: number): Promise<string> {
  const counter = new DataView(new ArrayBuffer(8))
  counter.setBigUint64(0, BigInt(Math.floor(now / 1000 / period)))
  const key = await crypto.subtle.importKey('raw', decodeBase32(secret), { name: 'HMAC', hash: algorithm }, false, ['sign'])
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, counter.buffer))
  const offset = mac.getUint8(mac.byteLength - 1) & 0xf
  return String((mac.getUint32(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0')
}

type Detector = { detect: (image: ImageBitmap) => Promise<{ rawValue: string }[]> }
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> }

const detectorClass = () => (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector

export const canReadQr = async () => !!(await detectorClass()?.getSupportedFormats().catch((): string[] => []))?.some((format) => format === 'qr_code')

export async function readQr(image: Blob): Promise<string> {
  const bitmap = await createImageBitmap(image)
  const [found] = await new (detectorClass()!)({ formats: ['qr_code'] }).detect(bitmap)
  if (!found) throw new Error('No QR code found in that picture')
  return found.rawValue
}
