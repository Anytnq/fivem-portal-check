import type { AppConfig, DiscordState, AppUpdateState, ConflictChoice, DownloadConflict, Downloadable, DownloadProgress, ServerProgress, ServerScript, ServerState } from '../shared/types'
import type { Api } from './index'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const days = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

/** Your own assets in the demo, with the version a download would fetch. */
const own: [string, string][] = [['tgiann-hud', '2.3.0'], ['tgiann-housing', '3.0.0-b2'], ['tgiann-garage', '2.8.0'], ['tgiann-phone', '1.4.0'], ['tgiann-inventory', '4.1.2']]

const config: AppConfig = {
  downloadDir: 'D:\\FiveM\\downloads',
  downloadExtract: true,
  servers: { dirs: ['D:\\FXServer\\server-data\\resources'], auto: true, interval: 60, backup: true, keep: ['config.lua'], links: {} },
  mcp: { enabled: true, port: 47823 },
  discord: { enabled: true, channel: '813192868906532905', roleId: '1133238864895550002' },
  discordToken: true
}

const discord: DiscordState = { status: 'online', bot: 'Portal Check', error: null }

const granted: Downloadable[] = (
  [
    ['bodycam', 'Northwind Studio', 2, 40, true, true],
    ['dealership', 'Northwind Studio', 30, 200, false, true],
    ['fuel-system', 'Lowrider Labs', 5, 90, true, true],
    ['interiors-pack', 'Blocky Maps', 120, 300, false, true],
    ['lockpick-minigame', 'Lowrider Labs', 60, 61, false, true],
    ['mdt', 'Pacific Devs', 1, 15, true, true],
    ['racing-ui', 'Pacific Devs', 14, 150, false, true],
    ['weather-sync', 'Blocky Maps', 400, 410, false, false]
  ] as const
).map(([name, author, updatedDays, receivedDays, updated, active], i) => ({
  key: `asset-grants:${90000 + i}`,
  entity: 'asset-grants',
  entityId: 90000 + i,
  name,
  author,
  version: null,
  updatedAt: days(updatedDays),
  receivedAt: days(receivedDays),
  updated,
  unavailable: active ? null : 'No active version'
}))

const serverDir = 'D:\\FXServer\\server-data\\resources'
const serverRow = (name: string, folder: string, version: string | null, portal: string | null, grant: [number, string, string] | null, extra: Partial<ServerScript> = {}): ServerScript => {
  const status = !grant ? 'unmatched' : !portal || !version ? 'unknown' : version === portal ? 'latest' : 'outdated'
  return { path: `${serverDir}\\${folder}\\${name}`, name, server: serverDir, folder, version, escrowed: true, grantId: grant?.[0] ?? null, assetName: grant?.[1] ?? null, author: grant?.[2] ?? null, matchedBy: grant ? 'installed' : null, portalVersion: portal, status, note: null, ...extra }
}
const serverScripts: ServerScript[] = [
  serverRow('bodycam', '[scripts]', '1.2.0', '1.3.1', [90000, 'bodycam', 'Northwind Studio']),
  serverRow('fuel-system', '[scripts]', '2.0.4', '2.1.0', [90002, 'fuel-system', 'Lowrider Labs']),
  serverRow('mdt', '[police]', '3.4.0', '3.5.2', [90005, 'mdt', 'Pacific Devs']),
  serverRow('dealership', '[scripts]', '1.8.0', '1.8.0', [90001, 'dealership', 'Northwind Studio']),
  serverRow('racing-ui', '[scripts]', '0.9.3', '0.9.3', [90006, 'racing-ui', 'Pacific Devs']),
  serverRow('lockpick', '[minigames]', '1.0.1', '1.0.1', [90004, 'lockpick-minigame', 'Lowrider Labs'], { matchedBy: 'link' }),
  serverRow('weather-sync', '[scripts]', null, '2.2.0', [90007, 'weather-sync', 'Blocky Maps'], { note: 'fxmanifest.lua has no version. Update by hand if needed.' }),
  serverRow('tgiann-core', '[tgiann]', '1.6.0', '1.7.0', [90010, 'tgiann-core', 'TGIANN'], { escrowed: false, note: 'No .fxap file, so this looks like an open copy. It is only updated by hand.' }),
  serverRow('oxmysql', '[standalone]', '2.11.2', null, null),
  serverRow('ox_lib', '[standalone]', '3.30.0', null, null),
  serverRow('es_extended', '[core]', '1.12.4', null, null)
]
const serverState: ServerState = {
  scripts: serverScripts,
  grants: granted.map((g) => ({ id: g.entityId, name: g.name, author: g.author })),
  checking: false,
  updating: false,
  step: null,
  checkedAt: new Date(Date.now() - 4 * 60000).toISOString(),
  nextCheck: new Date(Date.now() + 56 * 60000).toISOString(),
  error: null
}
const serverStateListeners = new Set<(s: ServerState) => void>()
const serverProgressListeners = new Set<(p: ServerProgress) => void>()
const emitServers = () => serverStateListeners.forEach((cb) => cb({ ...serverState, scripts: [...serverScripts] }))

const downloadListeners = new Set<(p: DownloadProgress) => void>()
const emitDownload = (p: DownloadProgress) => downloadListeners.forEach((cb) => cb(p))
let cancelDownloadDemo = false
const conflictListeners = new Set<(c: DownloadConflict[]) => void>()
let answerDemo: ((choices: Record<string, ConflictChoice>) => void) | null = null

let appUpdate: AppUpdateState = { status: 'latest', current: '2.0.0', version: null, notes: '', percent: 0, portable: false, error: null }
const appUpdateListeners = new Set<(s: AppUpdateState) => void>()
const setAppUpdate = (patch: Partial<AppUpdateState>) => {
  appUpdate = { ...appUpdate, ...patch }
  appUpdateListeners.forEach((cb) => cb(appUpdate))
}

export const demoApi: Api = {
  getConfig: async () => config,
  checkAuth: async () => ({ ok: true, reason: null }),
  login: async () => true,
  logout: async () => undefined,
  browserLogin: async () => true,
  cancelBrowserLogin: async () => undefined,
  openExtensionFolder: async () => '',
  getAppUpdate: async () => appUpdate,
  checkAppUpdate: async () => setAppUpdate({ status: 'available', version: '2.1.0', notes: 'New\n\n• /update in Discord shows the outdated scripts first\n• download_assets can unzip into another folder' }),
  downloadAppUpdate: async () => {
    for (const percent of [12, 38, 64, 91]) {
      setAppUpdate({ status: 'downloading', percent })
      await wait(300)
    }
    setAppUpdate({ status: 'ready', percent: 100 })
  },
  installAppUpdate: async () => setAppUpdate({ status: 'latest', current: '2.1.0', version: null, notes: '', percent: 0 }),
  onAppUpdate: (cb) => {
    appUpdateListeners.add(cb)
    return () => appUpdateListeners.delete(cb)
  },
  openLog: async () => '',
  listDownloadables: async (entity) =>
    entity === 'asset-grants'
      ? granted
      : own.map(([name, version], i) => ({ key: `assets:${41200 + i * 37}`, entity: 'assets', entityId: 41200 + i * 37, name, author: null, version, updatedAt: days(i * 7 + 1), receivedAt: null, updated: false, unavailable: null })),
  pickDownloadDir: async () => config,
  setDownloadExtract: async (on) => {
    config.downloadExtract = on
    return { ...config }
  },
  openDownloadDir: async () => '',
  startDownloads: async (keys) => {
    cancelDownloadDemo = false
    let done = 0
    let skipped = 0
    // The first two unzipped downloads find their folder already there: one from an earlier download, one not.
    const taken = config.downloadExtract ? keys.slice(0, 2) : []
    for (const key of keys) {
      if (cancelDownloadDemo) break
      for (const progress of [0.15, 0.45, 0.8]) {
        emitDownload({ key, status: 'running', progress })
        await wait(120)
      }
      if (taken.includes(key)) {
        emitDownload({ key, status: 'running', message: 'Waiting for your choice', version: '1.2.0' })
        continue
      }
      emitDownload({ key, status: 'done', message: config.downloadExtract ? 'Unpacked' : 'Saved', version: '1.2.0' })
      done++
    }
    if (!taken.length) return { done, failed: 0, skipped }
    const name = (key: string) => granted.find((g) => g.key === key)?.name ?? key
    const choices = cancelDownloadDemo
      ? {}
      : await new Promise<Record<string, ConflictChoice>>((resolve) => {
          answerDemo = resolve
          conflictListeners.forEach((cb) => cb(taken.map((key, i) => ({ id: key, name: name(key), existing: name(key), asset: name(key), sameAsset: i === 0 }))))
        })
    for (const key of taken) {
      const replaced = choices[key] === 'replace'
      emitDownload({ key, status: replaced ? 'done' : 'skipped', message: replaced ? `Unpacked to ${name(key)}` : `Kept the ${name(key)} already there`, version: '1.2.0' })
      if (replaced) done++
      else skipped++
    }
    return { done, failed: 0, skipped }
  },
  cancelDownloads: async () => {
    cancelDownloadDemo = true
    answerDemo?.({})
    answerDemo = null
  },
  onDownloadProgress: (cb) => {
    downloadListeners.add(cb)
    return () => downloadListeners.delete(cb)
  },
  onDownloadConflicts: (cb) => {
    conflictListeners.add(cb)
    return () => conflictListeners.delete(cb)
  },
  resolveConflicts: async (choices) => {
    answerDemo?.(choices)
    answerDemo = null
  },
  getServers: async () => ({ ...serverState, scripts: [...serverScripts] }),
  addServerDir: async () => config,
  removeServerDir: async () => config,
  checkServers: async () => {
    serverState.checking = true
    emitServers()
    await wait(600)
    serverState.checking = false
    serverState.checkedAt = new Date().toISOString()
    emitServers()
  },
  updateServerScripts: async (paths) => {
    serverState.updating = true
    emitServers()
    for (const path of paths) {
      const row = serverScripts.find((s) => s.path === path)
      if (!row) continue
      for (const progress of [0.2, 0.55, 0.9]) {
        serverProgressListeners.forEach((cb) => cb({ path, status: 'running', message: `Downloading ${row.portalVersion}`, progress }))
        await wait(150)
      }
      Object.assign(row, { version: row.portalVersion, status: 'latest', note: null })
      serverProgressListeners.forEach((cb) => cb({ path, status: 'done', message: `Updated to ${row.portalVersion}, kept 1 of your files` }))
    }
    serverState.updating = false
    emitServers()
    return { done: paths.length, failed: 0 }
  },
  cancelServerUpdates: async () => undefined,
  setServerSettings: async (patch) => {
    config.servers = { ...config.servers, ...patch }
    return { ...config }
  },
  linkServerScript: async () => undefined,
  openServerBackups: async () => '',
  onServerState: (cb) => {
    serverStateListeners.add(cb)
    return () => serverStateListeners.delete(cb)
  },
  onServerProgress: (cb) => {
    serverProgressListeners.add(cb)
    return () => serverProgressListeners.delete(cb)
  },
  mcpState: async () => ({ running: config.mcp.enabled, url: `http://127.0.0.1:${config.mcp.port}/mcp`, error: null }),
  setMcp: async (patch) => {
    config.mcp = { ...config.mcp, ...patch }
    return { running: config.mcp.enabled, url: `http://127.0.0.1:${config.mcp.port}/mcp`, error: null }
  },
  copyMcpCommand: async () => undefined,
  rotateMcpToken: async () => undefined,
  discordState: async () => discord,
  setDiscord: async (patch) => {
    config.discord = { ...config.discord, ...patch }
    return { ...config }
  },
  setDiscordToken: async (value) => {
    config.discordToken = Boolean(value)
    return { ...config }
  },
  testDiscord: async () => 'Test message sent.',
  onDiscordState: () => () => undefined
}
