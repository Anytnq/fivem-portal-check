import { mkdirSync, mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.0.0', isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } }))

const { downloadDirProblem } = await import('../src/main/servers')

describe('download folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'fpc-dirs-'))
  const server = join(root, 'server-data', 'resources')
  mkdirSync(server, { recursive: true })

  it('must lie outside every server folder, so nothing lands in the server', () => {
    expect(downloadDirProblem(join(root, 'downloads'), [server])).toBeNull()
    expect(downloadDirProblem(null, [server])).toBeNull()
    expect(downloadDirProblem(server, [server])).toMatch(/overlap/)
    expect(downloadDirProblem(join(server, '[updates]'), [server])).toMatch(/overlap/)
    expect(downloadDirProblem(root, [server])).toMatch(/overlap/)
  })
})
