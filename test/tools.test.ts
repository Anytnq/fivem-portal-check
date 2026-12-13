import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, vi } from 'vitest'
import { createMcpServer, type McpBackend } from '../src/main/mcp/tools'

function fakeBackend(): McpBackend {
  return {
    serverStatus: vi.fn(() => ({ scripts: [] })),
    checkServers: vi.fn(() => 'Check started.'),
    updateServers: vi.fn(() => ({ started: [], skipped: [] })),
    cancelServerUpdate: vi.fn(() => 'No server download is running.'),
    linkServerScript: vi.fn(async () => 'linked'),
    listDownloadable: vi.fn(async () => []),
    download: vi.fn(async () => ({ jobId: 'j' })),
    downloadStatus: vi.fn(() => ({ status: 'done' })),
    cancelDownload: vi.fn(() => 'No download is running.'),
    findAssets: vi.fn(async () => [{ id: 1, name: 'tgiann-hud' }]),
    asset: vi.fn(async (id) => ({ id, versions: [] })),
    upgrade: vi.fn(async () => {
      throw new Error('No version of this asset can be upgraded for Enhanced.')
    })
  }
}

async function connect(backend: McpBackend): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer(backend, '0.0.0-test').connect(a)
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(b)
  return client
}

const text = (r: unknown): string => ((r as { content: { text: string }[] }).content[0]?.text ?? '')

describe('MCP tools', () => {
  it('lists every tool, read-only ones marked', async () => {
    const client = await connect(fakeBackend())
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'cancel_download',
        'cancel_server_download',
        'check_server_scripts',
        'download_assets',
        'download_server_updates',
        'download_status',
        'find_portal_assets',
        'link_server_script',
        'list_downloadable_assets',
        'portal_asset',
        'server_status',
        'upgrade_for_enhanced'
      ].sort()
    )
    // It only downloads: nothing on the server changes.
    expect(tools.find((t) => t.name === 'download_server_updates')?.annotations?.destructiveHint).toBe(false)
    expect(tools.find((t) => t.name === 'portal_asset')?.annotations?.readOnlyHint).toBe(true)
    expect(tools.find((t) => t.name === 'upgrade_for_enhanced')?.annotations?.readOnlyHint).toBe(false)
  })

  it('downloads every outdated script when no script is named', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    await client.callTool({ name: 'download_server_updates', arguments: {} })
    expect(backend.updateServers).toHaveBeenLastCalledWith('outdated')
    await client.callTool({ name: 'download_server_updates', arguments: { scripts: ['bodycam'] } })
    expect(backend.updateServers).toHaveBeenLastCalledWith(['bodycam'])
  })

  it('downloads every updated granted asset by default and skips taken folders', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    await client.callTool({ name: 'download_assets', arguments: { list: 'granted' } })
    expect(backend.download).toHaveBeenCalledWith('granted', 'updated', 'skip', undefined)
  })

  it('refuses a bad asset id before the backend sees it', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    const r = await client.callTool({ name: 'portal_asset', arguments: { asset_id: -3 } })
    expect(r.isError).toBe(true)
    expect(backend.asset).not.toHaveBeenCalled()
  })

  it('returns backend errors as tool errors', async () => {
    const client = await connect(fakeBackend())
    const r = await client.callTool({ name: 'upgrade_for_enhanced', arguments: { asset_id: 7 } })
    expect(r.isError).toBe(true)
    expect(text(r)).toMatch(/can be upgraded/)
  })
})
