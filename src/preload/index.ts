import { contextBridge, ipcRenderer } from 'electron'
import { demoApi } from './demo'
import type { AppConfig, DiscordSettings, DiscordState, McpSettings, McpState, AppUpdateState, ConflictChoice, DownloadConflict, DownloadEntity, DownloadProgress, DownloadResult, Downloadable, ServerProgress, ServerSettings, ServerState } from '../shared/types'

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const res = await ipcRenderer.invoke(channel, ...args)
  if (!res.ok) throw Object.assign(new Error(res.error), { auth: res.auth })
  return res.data as T
}

function on<T>(channel: string, cb: (data: T) => void): () => void {
  const listener = (_: unknown, data: T): void => cb(data)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  getConfig: () => call<AppConfig>('config:get'),
  getServers: () => call<ServerState>('servers:get'),
  checkAuth: () => call<{ ok: boolean; reason: string | null }>('auth:check'),
  login: () => call<boolean>('auth:login'),
  logout: () => call<void>('auth:logout'),
  browserLogin: () => call<boolean>('auth:browserLogin'),
  cancelBrowserLogin: () => call<void>('auth:cancelBrowserLogin'),
  openExtensionFolder: () => call<string>('extension:open'),
  getAppUpdate: () => call<AppUpdateState>('appUpdate:get'),
  checkAppUpdate: () => call<void>('appUpdate:check'),
  downloadAppUpdate: () => call<void>('appUpdate:download'),
  installAppUpdate: () => call<void>('appUpdate:install'),
  onAppUpdate: (cb: (s: AppUpdateState) => void) => on('appUpdate:state', cb),
  openLog: () => call<string>('log:open'),
  listDownloadables: (entity: DownloadEntity) => call<Downloadable[]>('downloads:list', entity),
  pickDownloadDir: () => call<AppConfig>('downloads:pickDir'),
  setDownloadExtract: (on: boolean) => call<AppConfig>('downloads:extract', on),
  openDownloadDir: () => call<string>('downloads:open'),
  startDownloads: (keys: string[]) => call<DownloadResult>('downloads:start', keys),
  cancelDownloads: () => call<void>('downloads:cancel'),
  onDownloadProgress: (cb: (p: DownloadProgress) => void) => on('download:progress', cb),
  onDownloadConflicts: (cb: (conflicts: DownloadConflict[]) => void) => on('download:conflicts', cb),
  resolveConflicts: (choices: Record<string, ConflictChoice>) => call<void>('downloads:resolve', choices),
  addServerDir: () => call<AppConfig>('servers:addDir'),
  removeServerDir: (dir: string) => call<AppConfig>('servers:removeDir', dir),
  checkServers: () => call<void>('servers:check'),
  updateServerScripts: (paths: string[]) => call<{ done: number; failed: number }>('servers:update', paths),
  cancelServerUpdates: () => call<void>('servers:cancel'),
  setServerSettings: (patch: Partial<Pick<ServerSettings, 'auto' | 'interval' | 'backup' | 'keep'>>) => call<AppConfig>('servers:settings', patch),
  linkServerScript: (path: string, grantId: number | null) => call<void>('servers:link', path, grantId),
  openServerBackups: (server: string) => call<string>('servers:openBackups', server),
  onServerState: (cb: (s: ServerState) => void) => on('servers:state', cb),
  onServerProgress: (cb: (p: ServerProgress) => void) => on('servers:progress', cb),
  mcpState: () => call<McpState>('mcp:state'),
  setMcp: (patch: Partial<McpSettings>) => call<McpState>('mcp:set', patch),
  copyMcpCommand: () => call<void>('mcp:copyCommand'),
  rotateMcpToken: () => call<void>('mcp:rotate'),
  discordState: () => call<DiscordState>('discord:state'),
  setDiscord: (patch: Partial<DiscordSettings>) => call<AppConfig>('discord:set', patch),
  setDiscordToken: (value: string | null) => call<AppConfig>('discord:token', value),
  testDiscord: () => call<string>('discord:test'),
  onDiscordState: (cb: (s: DiscordState) => void) => on('discord:state', cb)
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', process.argv.includes('--portal-push-demo') ? demoApi : api)
