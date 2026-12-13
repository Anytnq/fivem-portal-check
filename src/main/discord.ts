import type { DiscordState, ServerEvent, ServerScript, ServerUpdateSource } from '../shared/types'
import { log } from './log'
import { checkServersNow, startServerUpdate } from './remote'
import { getSecret } from './secrets'
import { serverState } from './servers'
import { getConfig } from './store'

// A Discord bot over the gateway, without a library: it posts server updates to one channel and answers
// /status, /check and /download in that channel's server while the app is open.

const api = 'https://discord.com/api/v10'
const gateway = 'wss://gateway.discord.gg/?v=10&encoding=json'
export const snowflake = /^\d{5,25}$/

const ADMINISTRATOR = 1n << 3n
const MANAGE_GUILD = 1n << 5n
const EPHEMERAL = 1 << 6

const green = 0x36ff9f
const orange = 0xff9230
const red = 0xff4245

let state: DiscordState = { status: 'off', bot: null, error: null }
let emitState: (s: DiscordState) => void = () => undefined
let ws: WebSocket | null = null
let beat: NodeJS.Timeout | null = null
let retry: NodeJS.Timeout | null = null
let seq: number | null = null
let acked = true
let appId: string | null = null
let guildId: string | null = null
let failures = 0

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function set(patch: Partial<DiscordState>): void {
  state = { ...state, ...patch }
  emitState(state)
}

export const discordState = (): DiscordState => state

async function rest<T>(path: string, init: RequestInit = {}, token = getSecret('botToken')): Promise<T> {
  if (!token) throw new Error('Add the bot token in Settings.')
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(api + path, {
      ...init,
      signal: AbortSignal.timeout(15_000),
      headers: { ...init.headers, Authorization: `Bot ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) }
    })
    const body = (await res.json().catch(() => null)) as { message?: string; retry_after?: number } | null
    if (res.status === 429 && attempt < 2) {
      await wait(Math.min(10, body?.retry_after ?? 1) * 1000)
      continue
    }
    if (!res.ok) throw new Error(`Discord: ${body?.message ?? `HTTP ${res.status}`}`)
    return body as T
  }
}

// ---------- Messages ----------

/** Names go in code spans, so a script name can not turn into Markdown or a mention. */
const code = (text: string | null | undefined): string => `\`${(text ?? '?').replace(/`/g, "'")}\``

function lines(items: string[], max = 25): string {
  const shown = items.slice(0, max)
  if (items.length > max) shown.push(`…and ${items.length - max} more`)
  return shown.join('\n').slice(0, 4000)
}

const outdatedLine = (s: ServerScript): string => `${code(s.name)} ${s.version ?? '?'} → **${s.portalVersion}**${s.status === 'downloaded' ? ' · downloaded, install it' : ''}`

const sourceText: Record<ServerUpdateSource, string> = { app: 'from the app', auto: 'automatically', mcp: 'by an AI tool', discord: 'from Discord' }

export function eventEmbed(e: ServerEvent) {
  if (e.kind === 'outdated') {
    return { title: e.scripts.length === 1 ? 'Update available' : `${e.scripts.length} updates available`, color: orange, description: lines(e.scripts.map(outdatedLine)) }
  }
  const ok = e.results.filter((r) => r.ok)
  const bad = e.results.filter((r) => !r.ok)
  return {
    title: bad.length ? `${ok.length} downloaded, ${bad.length} failed` : ok.length === 1 ? 'Update downloaded' : `${ok.length} updates downloaded`,
    color: bad.length ? red : green,
    description: lines([...ok.map((r) => `✅ ${code(r.name)} ${r.message}`), ...bad.map((r) => `❌ ${code(r.name)} ${r.message.slice(0, 180)}`)]),
    footer: { text: `Downloaded ${sourceText[e.source]}. Nothing on the server was changed: install the new versions by hand.` }
  }
}

function canPost(): string | null {
  const { enabled, channel } = getConfig().discord
  return enabled && snowflake.test(channel) && getSecret('botToken') ? channel : null
}

/** Posts a server event to the channel; failures only go to the log. */
export function postServerEvent(e: ServerEvent): void {
  const channel = canPost()
  if (!channel) return
  rest(`/channels/${channel}/messages`, { method: 'POST', body: JSON.stringify({ embeds: [eventEmbed(e)], allowed_mentions: { parse: [] } }) }).catch((err) =>
    log('discord', `post failed: ${errorText(err)}`)
  )
}

export async function testDiscord(): Promise<string> {
  const { channel } = getConfig().discord
  if (!snowflake.test(channel)) throw new Error('Add the channel ID in Settings.')
  await rest(`/channels/${channel}/messages`, {
    method: 'POST',
    body: JSON.stringify({ embeds: [{ title: 'FiveM Portal Check is connected', color: green, description: 'New versions and downloads are posted here. Try /status.' }], allowed_mentions: { parse: [] } })
  })
  return 'Test message sent.'
}

// ---------- Slash commands ----------

const commands = [
  { name: 'status', description: 'Which server scripts are outdated', type: 1 },
  { name: 'check', description: 'Check the portal for new versions now', type: 1 },
  {
    name: 'download',
    description: 'Download the new version of a server script, or of every outdated one',
    type: 1,
    options: [{ type: 3, name: 'script', description: 'Script folder name; leave empty for every outdated script', required: false, autocomplete: true }]
  }
]

interface Interaction {
  id: string
  token: string
  type: number
  guild_id?: string
  member?: { roles: string[]; permissions: string }
  data?: { name: string; options?: { name: string; value: string; focused?: boolean }[] }
}

const reply = (i: Interaction, type: number, data?: unknown): Promise<unknown> => rest(`/interactions/${i.id}/${i.token}/callback`, { method: 'POST', body: JSON.stringify({ type, data }) })
const edit = (i: Interaction, data: unknown): Promise<unknown> => rest(`/webhooks/${appId}/${i.token}/messages/@original`, { method: 'PATCH', body: JSON.stringify(data) })

function allowed(i: Interaction): boolean {
  const perms = BigInt(i.member?.permissions ?? '0')
  const { roleId } = getConfig().discord
  return (perms & (ADMINISTRATOR | MANAGE_GUILD)) !== 0n || (snowflake.test(roleId) && Boolean(i.member?.roles.includes(roleId)))
}

function statusEmbed() {
  const s = serverState()
  const rows = s.scripts ?? []
  const outdated = rows.filter((r) => r.status === 'outdated' || r.status === 'downloaded')
  const unknown = rows.filter((r) => r.status === 'unknown').length
  const checked = s.checkedAt ? `<t:${Math.floor(Date.parse(s.checkedAt) / 1000)}:R>` : 'never'
  return {
    title: outdated.length ? `${outdated.length} of ${rows.length} scripts outdated` : `All ${rows.length} scripts up to date`,
    color: outdated.length ? orange : green,
    description: [lines(outdated.map(outdatedLine)), `Last check ${checked}${unknown ? ` · ${unknown} could not be compared` : ''}${s.checking ? ' · checking now' : s.updating ? ' · downloading now' : ''}`]
      .filter(Boolean)
      .join('\n\n')
  }
}

async function onInteraction(i: Interaction): Promise<void> {
  if (i.guild_id !== guildId || !i.data) return
  const option = i.data.options?.find((o) => o.name === 'script')
  // Autocomplete: outdated scripts first.
  if (i.type === 4) {
    const q = (option?.value ?? '').toLowerCase()
    const rows = (serverState().scripts ?? []).filter((r) => r.grantId !== null && r.name.toLowerCase().includes(q))
    rows.sort((a, b) => Number(b.status === 'outdated') - Number(a.status === 'outdated') || a.name.localeCompare(b.name))
    const choices = rows.slice(0, 25).map((r) => ({ name: `${r.name}${r.status === 'outdated' ? ` (${r.version ?? '?'} → ${r.portalVersion})` : ''}`.slice(0, 100), value: r.name.slice(0, 100) }))
    await reply(i, 8, { choices })
    return
  }
  if (i.type !== 2) return
  const name = i.data.name
  if (name === 'status') {
    await reply(i, 4, { embeds: [statusEmbed()], allowed_mentions: { parse: [] } })
    return
  }
  if (!allowed(i)) {
    await reply(i, 4, { content: 'You need Manage Server or the role set in FiveM Portal Check for this.', flags: EPHEMERAL })
    return
  }
  log('discord', `/${name}${option ? ` ${option.value}` : ''}`)
  await reply(i, 5)
  try {
    if (name === 'check') {
      await checkServersNow()
      await edit(i, { embeds: [statusEmbed()], allowed_mentions: { parse: [] } })
    } else if (name === 'download') {
      const { started, skipped } = startServerUpdate(option?.value ? [option.value] : 'outdated', 'discord')
      const text = [
        started.length ? `Downloading ${started.map(code).join(', ')}. The result is posted here when it ends.` : 'Nothing to download.',
        ...skipped.map((s) => `Skipped ${code(s.name)}: ${s.reason}.`)
      ]
      await edit(i, { content: lines(text), allowed_mentions: { parse: [] } })
    }
  } catch (e) {
    await edit(i, { content: `Could not ${name}: ${errorText(e)}`.slice(0, 1900), allowed_mentions: { parse: [] } })
  }
}

// ---------- Gateway ----------

function send(op: number, d: unknown): void {
  ws?.send(JSON.stringify({ op, d }))
}

function stopSocket(): void {
  if (beat) clearInterval(beat)
  if (retry) clearTimeout(retry)
  beat = retry = null
  const old = ws
  ws = null
  old?.close(1000)
}

async function ready(d: { application: { id: string }; user: { username: string } }): Promise<void> {
  appId = d.application.id
  const channel = getConfig().discord.channel
  const info = await rest<{ guild_id?: string }>(`/channels/${channel}`)
  if (!info.guild_id) throw new Error('The channel is not in a server.')
  guildId = info.guild_id
  // Guild commands show up at once; a bulk overwrite is the same every time.
  await rest(`/applications/${appId}/guilds/${guildId}/commands`, { method: 'PUT', body: JSON.stringify(commands) })
  failures = 0
  set({ status: 'online', bot: d.user.username, error: null })
  log('discord', `online as ${d.user.username}`)
}

// Close codes that a reconnect can not fix.
const fatal: Record<number, string> = {
  4004: 'Discord refused the bot token.',
  4010: 'Invalid shard.',
  4011: 'Sharding required.',
  4012: 'Invalid gateway version.',
  4013: 'Invalid intents.',
  4014: 'Disallowed intents.'
}

function connect(): void {
  const token = getSecret('botToken')
  if (!token) return
  set({ status: 'connecting', error: null })
  const sock = new WebSocket(gateway)
  ws = sock
  sock.onmessage = (ev) => {
    if (sock !== ws) return
    const msg = JSON.parse(String(ev.data)) as { op: number; d: unknown; s: number | null; t: string | null }
    if (msg.s !== null) seq = msg.s
    if (msg.op === 10) {
      const interval = (msg.d as { heartbeat_interval: number }).heartbeat_interval
      acked = true
      beat = setInterval(() => {
        // No ack since the last beat: the connection is dead even if the socket looks open.
        if (!acked) return sock.close(4000)
        acked = false
        send(1, seq)
      }, interval)
      send(2, { token, intents: 0, properties: { os: 'windows', browser: 'fivem-portal-check', device: 'fivem-portal-check' } })
    } else if (msg.op === 11) acked = true
    else if (msg.op === 1) send(1, seq)
    else if (msg.op === 7 || msg.op === 9) sock.close(4000)
    else if (msg.op === 0 && msg.t === 'READY')
      ready(msg.d as Parameters<typeof ready>[0]).catch((e) => {
        set({ status: 'error', error: errorText(e) })
        log('discord', `setup failed: ${errorText(e)}`)
        stopSocket()
      })
    else if (msg.op === 0 && msg.t === 'INTERACTION_CREATE') onInteraction(msg.d as Interaction).catch((e) => log('discord', `command failed: ${errorText(e)}`))
  }
  sock.onclose = (ev) => {
    if (sock !== ws) return
    if (beat) clearInterval(beat)
    beat = null
    ws = null
    seq = null
    if (fatal[ev.code]) {
      set({ status: 'error', error: fatal[ev.code] })
      log('discord', `closed: ${fatal[ev.code]}`)
      return
    }
    // ponytail: identifies again instead of resuming; fine for one small bot, add RESUME if Discord ever complains.
    const delay = Math.min(60_000, 2000 * 2 ** failures++)
    set({ status: 'connecting', error: `Connection lost, trying again in ${Math.round(delay / 1000)}s.` })
    retry = setTimeout(connect, delay)
  }
}

/** Starts, restarts or stops the bot to match Settings. */
export function syncDiscord(onState?: (s: DiscordState) => void): DiscordState {
  if (onState) emitState = onState
  stopSocket()
  failures = 0
  const { enabled, channel } = getConfig().discord
  if (!enabled) set({ status: 'off', bot: null, error: null })
  else if (!getSecret('botToken')) set({ status: 'error', bot: null, error: 'Add the bot token.' })
  else if (!snowflake.test(channel)) set({ status: 'error', bot: null, error: 'Add the channel ID.' })
  else connect()
  return state
}
