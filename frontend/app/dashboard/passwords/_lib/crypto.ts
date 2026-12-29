import { decode, decrypt, encode, encrypt, fromBase64, importItemKey, randomBytes, toBase64 } from '@/lib/crypto'
import { approval, unwrapFrom, verifyApproved, wrapFor, type Approval, type UserKeys } from '@/lib/userKeys'
import type { Totp } from './totp'
import type { NewShare, PasswordItem, PasswordUser, SealedContents } from '@/lib/passwords'

const GENERATED_LENGTH = 24
const GENERATED_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%&*+-=?@_'

type Bytes = Uint8Array<ArrayBuffer>

export type EntryKind = 'login' | 'note' | 'card' | 'file'
export type Card = { holder: string; number: string; expiry: string; code: string }
export type EntryContents = {
  name: string
  username: string
  password: string
  folderId: string | null
  // Older entries leave it out and those are logins
  kind?: EntryKind
  website?: string
  notes?: string
  totp?: Totp
  card?: Card
  fileLink?: string
  historyKeys?: string[]
}
export type FolderContents = { id: string; name: string; folderId: string | null; historyKeys?: string[]; historyDays?: number }
export type Recipient = { user: PasswordUser; viaFolder: boolean }
type OwnerRecord = { key: string; approved: Approval[]; historyKeys?: string[]; folderId?: string | null }

export type Opened<T> = { itemKey: Bytes; contents: T; approved?: Approval[] }
export type Damaged = { itemKey: Bytes; approved: Approval[]; historyKeys: string[] }
export type LoadedItem<T> = PasswordItem & { isOwner: boolean; opened?: Opened<T>; damaged?: Damaged }
export type LoadedEntry = LoadedItem<EntryContents>
export type LoadedFolder = LoadedItem<FolderContents>

// Only the owner can open this so the server and editors can't change who was approved
async function wrapForOwner(keys: UserKeys, itemKey: Bytes, approved: Approval[], contents: unknown): Promise<string> {
  const { historyKeys, folderId } = contents as Pick<FolderContents, 'historyKeys' | 'folderId'>
  const record: OwnerRecord = { key: toBase64(itemKey), approved, historyKeys, folderId: folderId ?? null }
  return toBase64(await encrypt(keys.ownerKey, encode(record)))
}

const openOwnerRecord = async (keys: UserKeys, wrappedKey: string) =>
  decode<OwnerRecord>(await decrypt(keys.ownerKey, fromBase64(wrappedKey)))

export const kindOf = (contents?: EntryContents): EntryKind => contents?.kind ?? 'login'

export const isMine = (keys: UserKeys, user: PasswordUser) => user.publicKey === toBase64(keys.publicKey)

export async function approve(keys: UserKeys, item: LoadedItem<unknown>, user: PasswordUser): Promise<Pick<NewShare, 'wrappedKey' | 'ownerKey'>> {
  const { itemKey, contents, approved = [] } = requireOpened(item)
  return {
    wrappedKey: await wrapFor(keys, user, itemKey),
    ownerKey: await wrapForOwner(keys, itemKey, [...approved, await approval(user)], contents),
  }
}

export async function seal(keys: UserKeys, contents: unknown, recipients: Recipient[], plaintext = encode(contents)): Promise<SealedContents> {
  const itemKey = randomBytes(32)
  const ciphertext = await encrypt(await importItemKey(itemKey), plaintext)

  const approved = await Promise.all(recipients
    .filter(({ user, viaFolder }) => !isMine(keys, user) && !viaFolder)
    .map(({ user }) => approval(user)))

  const shares = await Promise.all(recipients.map(async ({ user, viaFolder }) => ({
    userId: user.id,
    viaFolder,
    wrappedKey: isMine(keys, user) ? await wrapForOwner(keys, itemKey, approved, contents) : await wrapFor(keys, user, itemKey),
  })))
  return { ciphertext: toBase64(ciphertext), shares }
}

export async function open<T extends { folderId: string | null; historyKeys?: string[] }>(
  keys: UserKeys, { owner, ciphertext, wrappedKey }: Pick<PasswordItem, 'owner' | 'ciphertext' | 'wrappedKey'>, check: (value: unknown) => T,
): Promise<Opened<T>> {
  const record = isMine(keys, owner) ? await openOwnerRecord(keys, wrappedKey) : undefined
  const itemKey = record ? fromBase64(record.key) : await unwrapFrom(keys, owner, wrappedKey)
  const contents = check(decode(await decrypt(await importItemKey(itemKey), fromBase64(ciphertext))))
  if (record?.historyKeys) {
    // Only one extra or an editor could make it too big to save again
    const added = contents.historyKeys?.find((key) => !record.historyKeys!.includes(key))
    contents.historyKeys = [...record.historyKeys, ...added ? [added] : []]
  }
  // An editor could write a different one in the contents
  if (record?.folderId !== undefined) contents.folderId = record.folderId
  return { itemKey, contents, approved: record?.approved }
}

export const openRaw = async ({ itemKey }: Damaged, { ciphertext }: Pick<PasswordItem, 'ciphertext'>): Promise<Bytes> =>
  decrypt(await importItemKey(itemKey), fromBase64(ciphertext)).catch(() => encode(null))

export async function openDamaged(keys: UserKeys, { wrappedKey, folderId }: Pick<PasswordItem, 'wrappedKey' | 'folderId'>): Promise<Damaged | undefined> {
  const { key, approved, historyKeys = [key], folderId: place } = await openOwnerRecord(keys, wrappedKey)
  return place === folderId ? { itemKey: fromBase64(key), approved, historyKeys } : undefined
}

// Stops the server from moving it somewhere that's shared with others
export function verifyFolder(item: Pick<PasswordItem, 'folderId'>, contents: Pick<FolderContents, 'folderId'>): void {
  if ((contents.folderId ?? null) !== item.folderId) throw new Error('The server put this in a different folder or vault')
}

// Stops the server from passing a shared folder off as a private one
export function verifyFolderId(folder: Pick<PasswordItem, 'id'>, contents: Pick<FolderContents, 'id'>): void {
  if (contents.id !== folder.id) throw new Error('The server passed this off as a different folder or vault')
}

const BROKEN = "This includes something that can't be decrypted. Bring an older version of it back or delete it first"

export function requireOpened<T>(item: LoadedItem<T>): Opened<T> {
  if (!item.opened) throw new Error(BROKEN)
  return item.opened
}

export function requireKey(item: LoadedItem<unknown>): Opened<unknown> | Damaged {
  const known = item.opened ?? item.damaged
  if (!known) throw new Error(BROKEN)
  return known
}

async function directMembers(item?: LoadedItem<unknown>): Promise<PasswordUser[]> {
  if (!item) return []
  const { approved = [] } = requireKey(item)
  const direct = item.shares.filter(({ viaFolder }) => !viaFolder).map(({ user }) => user)
  await Promise.all(direct.map((user) => verifyApproved(approved, user)))
  return direct
}

export async function folderMembers(folder?: LoadedFolder, vault?: LoadedFolder): Promise<PasswordUser[]> {
  if (folder && folder.folderId !== (vault?.id ?? null)) throw new Error('This folder is in a different vault')
  const members = [...await directMembers(vault), ...await directMembers(folder)]
  return [...new Map(members.map((user) => [user.id, user])).values()]
}

export async function itemRecipients(owner: PasswordUser, item: LoadedItem<unknown> | undefined, members: PasswordUser[]): Promise<Recipient[]> {
  const recipients = new Map<string, Recipient>([[owner.id, { user: owner, viaFolder: false }]])
  for (const user of members) recipients.set(user.id, { user, viaFolder: true })
  for (const user of await directMembers(item)) recipients.set(user.id, { user, viaFolder: false })
  return [...recipients.values()]
}

export function generatePassword(): string {
  // Without this some characters would be more likely than others
  const limit = 256 - (256 % GENERATED_CHARACTERS.length)
  let password = ''
  while (password.length < GENERATED_LENGTH) {
    const [value] = randomBytes(1)
    if (value < limit) password += GENERATED_CHARACTERS[value % GENERATED_CHARACTERS.length]
  }
  return password
}
