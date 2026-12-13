import { tmpdir } from 'os'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.0.0', isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } }))

const { eventEmbed } = await import('../src/main/discord')

const row = (name: string, escrowed = true) => ({ path: `C:/s/${name}`, name, server: 'C:/s', folder: '', version: '1.0.0', escrowed, grantId: 1, assetName: name, author: null, matchedBy: 'installed' as const, portalVersion: '1.1.0', status: 'outdated' as const, note: null })

describe('Discord posts', () => {
  it('lists outdated scripts in code spans, so a name can not ping or format', () => {
    const e = eventEmbed({ kind: 'outdated', scripts: [row('a`@everyone'), row('open', false)] })
    expect(e.title).toBe('2 updates available')
    expect(e.description).toContain("`a'@everyone` 1.0.0 → **1.1.0**")
    expect(e.description).toContain('open copy')
  })

  it('cuts long lists and counts the rest', () => {
    const e = eventEmbed({ kind: 'outdated', scripts: Array.from({ length: 30 }, (_, i) => row(`s${i}`)) })
    expect(e.description.split('\n')).toHaveLength(26)
    expect(e.description).toContain('…and 5 more')
  })

  it('reports failures red with who started the update', () => {
    const e = eventEmbed({ kind: 'updated', source: 'auto', results: [{ path: 'a', name: 'a', ok: true, message: '1.0.0 → 1.1.0' }, { path: 'b', name: 'b', ok: false, message: 'in use' }] })
    expect(e.title).toBe('1 updated, 1 failed')
    expect(e.color).toBe(0xff4245)
    expect(e.footer?.text).toContain('automatically')
  })
})
