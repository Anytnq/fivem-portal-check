import { app, safeStorage } from 'electron'
import { randomBytes } from 'crypto'
import { join } from 'path'
import { headless, seal, unseal } from './headless'
import { readJsonFile, writeJsonFile } from './jsonFile'

// Tokens and keys live apart from config.json, encrypted with the OS keychain
// (DPAPI on Windows), or headless with the service key; nothing is saved when encryption is not available.
// The renderer only sees which ones are set.
const file = join(app.getPath('userData'), 'secrets.json')
type StoredName = 'mcpToken' | 'botToken'

let data: Partial<Record<StoredName, string>> = readJsonFile(file) ?? {}

export const hasSecret = (name: StoredName): boolean => Boolean(data[name])

export function getSecret(name: StoredName): string | null {
  const value = data[name]
  if (!value) return null
  if (value.startsWith('aes:')) return unseal(value.slice(4))
  if (value.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
  return value.replace(/^plain:/, '')
}

export function setSecret(name: StoredName, value: string | null): void {
  const clean = value?.trim()
  data = { ...data }
  if (!clean) delete data[name]
  else if (headless) data[name] = 'aes:' + seal(clean)
  else if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows can not encrypt secrets for this account right now, so the value was not saved.')
  else data[name] = 'enc:' + safeStorage.encryptString(clean).toString('base64')
  writeJsonFile(file, data)
}

/** The bearer token of the MCP server; made on first use, a new one on rotate. Never shown to the window. */
export function mcpToken(rotate = false): string {
  const saved = rotate ? null : getSecret('mcpToken')
  if (saved) return saved
  const token = randomBytes(32).toString('base64url')
  setSecret('mcpToken', token)
  return token
}

