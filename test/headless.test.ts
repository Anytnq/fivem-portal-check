import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { keyFile, loadKey, seal, unseal } from '../src/main/headless'

describe('headless key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fpc-'))
  const file = join(dir, 'key')
  writeFileSync(file, 'x'.repeat(48), { mode: 0o600 })

  it('round-trips and refuses another key or changed data', () => {
    const k = loadKey(file)
    const sealed = seal('{"cookie":"secret"}', k)
    expect(sealed).not.toContain('secret')
    expect(unseal(sealed, k)).toBe('{"cookie":"secret"}')
    expect(() => unseal(sealed, Buffer.alloc(32))).toThrow(/key/)
    const bytes = Buffer.from(sealed, 'base64')
    bytes[bytes.length - 1] ^= 1
    expect(() => unseal(bytes.toString('base64'), k)).toThrow()
  })

  it('refuses a short key and finds the systemd credential first', () => {
    const short = join(dir, 'short')
    writeFileSync(short, 'abc', { mode: 0o600 })
    expect(() => loadKey(short)).toThrow(/too short/)
    expect(keyFile({ CREDENTIALS_DIRECTORY: '/run/credentials/x', PORTAL_CHECK_KEY_FILE: '/k' })).toBe(join('/run/credentials/x', 'portal-check-key'))
    expect(keyFile({ PORTAL_CHECK_KEY_FILE: '/k' })).toBe('/k')
    expect(() => keyFile({})).toThrow(/No key/)
  })
})
