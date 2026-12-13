import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import { readFileSync, statSync } from 'fs'
import { join } from 'path'

// Headless mode for a Linux server: `fivem-portal-check serve` runs everything without a window,
// the other commands set it up. No OS keychain there, so the portal session and the tokens are
// encrypted with AES-256-GCM, with a key from a systemd credential or a key file.

export const commands = ['serve', 'login', 'logout', 'discord-token', 'mcp-token', 'help'] as const
export type Command = (typeof commands)[number]

function pickCommand(argv: string[]): Command | null {
  // `electron . login` in development, `fivem-portal-check login` when installed. Chromium flags start with a dash.
  const first = argv.slice(process.defaultApp ? 2 : 1).find((a) => !a.startsWith('-'))
  return commands.includes(first as Command) ? (first as Command) : null
}

export const command = pickCommand(process.argv)
export const headless = command !== null

export const keyName = 'portal-check-key'

/** Where the key comes from: systemd's LoadCredential=portal-check-key:..., or PORTAL_CHECK_KEY_FILE. */
export function keyFile(env = process.env): string {
  if (env.CREDENTIALS_DIRECTORY) return join(env.CREDENTIALS_DIRECTORY, keyName)
  if (env.PORTAL_CHECK_KEY_FILE) return env.PORTAL_CHECK_KEY_FILE
  throw new Error(`No key. Run it from the systemd service (LoadCredential=${keyName}:/etc/fivem-portal-check/key) or set PORTAL_CHECK_KEY_FILE.`)
}

let key: Buffer | null = null

export function loadKey(file = keyFile()): Buffer {
  if (process.platform !== 'win32' && statSync(file).mode & 0o077) throw new Error(`${file} can be read by other users. Run: chmod 600 ${file}`)
  const raw = readFileSync(file)
  if (raw.length < 32) throw new Error(`${file} is too short. Make one with: openssl rand -base64 48 > ${file}`)
  key = createHash('sha256').update(raw).digest()
  return key
}

const getKey = (): Buffer => key ?? loadKey()

/** iv (12) + tag (16) + ciphertext, base64. */
export function seal(text: string, k = getKey()): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', k, iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export function unseal(sealed: string, k = getKey()): string {
  const data = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', k, data.subarray(0, 12))
  decipher.setAuthTag(data.subarray(12, 28))
  try {
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('Can not decrypt the saved data: the key is not the one it was saved with.')
  }
}
