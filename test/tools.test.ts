import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, vi } from 'vitest'
import { createMcpServer, type McpBackend } from '../src/main/mcp/tools'

function fakeBackend(): McpBackend {
  return {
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
    expect(tools.map((t) => t.name).sort()).toEqual(['find_portal_assets', 'portal_asset', 'upgrade_for_enhanced'])
    expect(tools.find((t) => t.name === 'portal_asset')?.annotations?.readOnlyHint).toBe(true)
    expect(tools.find((t) => t.name === 'upgrade_for_enhanced')?.annotations?.readOnlyHint).toBe(false)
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
