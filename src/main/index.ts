import './paths'
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import type { DiscordSettings, McpSettings, ConflictChoice, DownloadConflict, DownloadEntity, DownloadProgress, ServerSettings } from '../shared/types'
import { checkAppUpdate, downloadAppUpdate, getAppUpdate, installAppUpdate, startAppUpdates } from './appUpdate'
import { browserLogin, cancelBrowserLogin, extensionDir } from './browserLogin'
import { busy } from './busy'
import { listDownloadables, runDownloads } from './downloads'
import { AuthError, checkAuth, login, logout } from './portal'
import { takeScreenshots } from './screenshots'
import { cancelServers, checkServers, linkServerScript, onServerEvent, realServerDir, rearmServers, rescanServers, serverBusy, serverDirProblem, serverState, startServers, updateServers, workDir } from './servers'
import { getConfig, updateConfig } from './store'
import { log, logFile } from './log'
import { mcpCommand, mcpState, syncMcp } from './mcp/service'
import { mcpToken, setSecret } from './secrets'
import { discordState, postServerEvent, snowflake, syncDiscord, testDiscord } from './discord'
import { setDownloadSink } from './remote'
import { headless } from './headless'
import { runCli } from './cli'

let win: BrowserWindow | null = null

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R> | R): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      if (event.sender !== win?.webContents) throw new Error('This window can not use the app')
      return { ok: true, data: await fn(...(args as A)) }
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e)
      log('ipc', `${channel} failed: ${error}`)
      return { ok: false, error, auth: e instanceof AuthError }
    }
  })
}

handle('config:get', () => getConfig())

handle('auth:check', () => checkAuth())
handle('auth:login', () => login(win, true))
handle('auth:logout', () => logout())
handle('auth:browserLogin', () =>
  browserLogin(() => {
    log('auth', 'browser session received')
    if (win?.isMinimized()) win.restore()
    win?.show()
    win?.focus()
  })
)
handle('auth:cancelBrowserLogin', () => cancelBrowserLogin())
handle('extension:open', () => shell.openPath(extensionDir()))

// ---------- Downloads ----------

const sendDownload = (p: DownloadProgress): void => win?.webContents.send('download:progress', p)

handle('downloads:list', (entity: DownloadEntity) => {
  if (entity !== 'assets' && entity !== 'asset-grants') throw new Error('Unknown list')
  return listDownloadables(entity)
})
handle('downloads:pickDir', async () => {
  const res = await dialog.showOpenDialog(win!, { title: 'Download assets to', properties: ['openDirectory', 'createDirectory'], defaultPath: getConfig().downloadDir ?? app.getPath('downloads') })
  if (res.canceled || !res.filePaths[0]) return getConfig()
  return updateConfig((cfg) => (cfg.downloadDir = res.filePaths[0]))
})
handle('downloads:extract', (on: boolean) => updateConfig((cfg) => (cfg.downloadExtract = Boolean(on))))
handle('downloads:open', () => {
  const dir = getConfig().downloadDir
  if (!dir) throw new Error('Pick a download folder first')
  return shell.openPath(dir)
})
handle('downloads:start', async (keys: string[]) => {
  if (busy.downloading) throw new Error('A download is already running')
  if (serverBusy()) throw new Error(serversRunning)
  const { downloadDir, downloadExtract } = getConfig()
  if (!downloadDir) throw new Error('Pick a download folder first')
  busy.downloading = true
  busy.cancelDownloads = false
  try {
    log('download', `bulk ${keys.length} items -> ${downloadDir} extract=${downloadExtract}`)
    return await runDownloads(keys, downloadDir, downloadExtract, sendDownload, () => busy.cancelDownloads, askConflicts)
  } finally {
    busy.downloading = false
    answerConflicts = null
  }
})
// Taken folder names go to the window as one list; the run waits for the answer.
let answerConflicts: ((choices: Record<string, ConflictChoice>) => void) | null = null
const askConflicts = (conflicts: DownloadConflict[]): Promise<Record<string, ConflictChoice>> =>
  new Promise((resolve) => {
    answerConflicts = resolve
    win?.webContents.send('download:conflicts', conflicts)
  })
const answer = (choices: Record<string, ConflictChoice>): void => {
  const resolve = answerConflicts
  answerConflicts = null
  resolve?.(choices)
}
handle('downloads:resolve', (choices: Record<string, ConflictChoice>) => answer(choices && typeof choices === 'object' ? choices : {}))
handle('downloads:cancel', () => {
  busy.cancelDownloads = true
  // Cancelling while the list is open skips every taken name.
  answer({})
})

// ---------- Server updates ----------

const serversRunning = 'Server scripts are being checked or updated. Wait for it to finish, or cancel it on the Server page.'
const intervals = [15, 30, 60, 180, 360]

handle('servers:get', () => serverState())
handle('servers:addDir', async () => {
  const res = await dialog.showOpenDialog(win!, { title: 'Add server folder', properties: ['openDirectory'] })
  if (res.canceled || !res.filePaths[0]) return getConfig()
  const dirs = getConfig().servers.dirs
  const problem = serverDirProblem(res.filePaths[0], dirs)
  if (problem) throw new Error(problem)
  const cfg = updateConfig((c) => c.servers.dirs.push(realServerDir(res.filePaths[0])))
  await rescanServers()
  rearmServers()
  return cfg
})
handle('servers:removeDir', async (dir: string) => {
  const cfg = updateConfig((c) => (c.servers.dirs = c.servers.dirs.filter((d) => d !== dir)))
  await rescanServers()
  rearmServers()
  return cfg
})
handle('servers:check', () => checkServers())
handle('servers:update', async (paths: string[]) => {
  if (busy.downloading) throw new Error('Wait for the download to finish first.')
  if (!Array.isArray(paths)) throw new Error('Bad list')
  // Only scripts of the last scan, so the window can not name a folder elsewhere.
  const rows = (serverState().scripts ?? []).filter((s) => paths.includes(s.path) && s.grantId !== null)
  const open = rows.filter((s) => !s.escrowed)
  if (open.length) {
    const { response } = await dialog.showMessageBox(win!, {
      type: 'warning',
      buttons: ['Update', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Server scripts',
      message: open.length === 1 ? `Replace ${open[0].name} with the portal version?` : `Replace ${open.length} scripts with the portal version?`,
      detail: `${open.map((s) => s.name).join(', ')} ${open.length === 1 ? 'has' : 'have'} no .fxap file, so ${open.length === 1 ? 'it looks' : 'they look'} like open source copies. The portal version is the encrypted build.`
    })
    if (response !== 0) return { done: 0, failed: 0 }
    // A download may have started while the dialog was open.
    if (busy.downloading) throw new Error('Wait for the download to finish first.')
  }
  return updateServers(rows.map((s) => s.path))
})
handle('servers:cancel', () => cancelServers())
handle('servers:settings', (patch: Partial<Pick<ServerSettings, 'auto' | 'interval' | 'backup' | 'keep'>>) => {
  const cfg = updateConfig((c) => {
    if (typeof patch.auto === 'boolean') c.servers.auto = patch.auto
    if (typeof patch.backup === 'boolean') c.servers.backup = patch.backup
    if (intervals.includes(patch.interval as number)) c.servers.interval = patch.interval as number
    if (Array.isArray(patch.keep)) c.servers.keep = [...new Set(patch.keep.map((p) => String(p).trim().replace(/\\/g, '/')).filter(Boolean))].slice(0, 50)
  })
  // Turning auto on checks in a few seconds; any other change keeps the plan.
  if (patch.auto !== undefined || patch.interval !== undefined) rearmServers(patch.auto ? 3000 : undefined)
  return cfg
})
handle('servers:link', async (path: string, grantId: number | null) => {
  if (!(serverState().scripts ?? []).some((s) => s.path === path)) throw new Error('This script is not in your server folders')
  if (grantId !== null && !serverState().grants.some((g) => g.id === grantId)) throw new Error('This asset is not granted to you')
  updateConfig((c) => {
    if (grantId === null) delete c.servers.links[path]
    else c.servers.links[path] = grantId
  })
  await linkServerScript(grantId)
})
handle('servers:openBackups', (server: string) => {
  if (!getConfig().servers.dirs.includes(server)) throw new Error('Not one of your server folders')
  const dir = join(workDir(server), 'backups')
  if (!existsSync(dir)) throw new Error('No backups yet')
  return shell.openPath(dir)
})

handle('log:open', () => shell.openPath(logFile))

// ---------- MCP ----------

handle('mcp:state', () => mcpState())
handle('mcp:set', async (patch: Partial<McpSettings>) => {
  const port = patch.port === undefined ? undefined : Number(patch.port)
  if (port !== undefined && (!Number.isInteger(port) || port < 1024 || port > 65535)) throw new Error('Pick a port from 1024 to 65535.')
  updateConfig((cfg) => {
    if (patch.enabled !== undefined) cfg.mcp.enabled = Boolean(patch.enabled)
    if (port !== undefined) cfg.mcp.port = port
  })
  return syncMcp()
})
// The token stays in the main process: it goes to the clipboard inside the command, never to the window.
handle('mcp:copyCommand', () => clipboard.writeText(mcpCommand()))
handle('mcp:rotate', () => {
  mcpToken(true)
  clipboard.writeText(mcpCommand())
})

// ---------- Discord ----------

const sendDiscord = (): void => {
  syncDiscord((s) => win?.webContents.send('discord:state', s))
}

handle('discord:state', () => discordState())
handle('discord:set', (patch: Partial<DiscordSettings>) => {
  for (const key of ['channel', 'roleId'] as const) {
    const v = patch[key]
    if (v !== undefined && (typeof v !== 'string' || (v.trim() && !snowflake.test(v.trim())))) throw new Error(`${key === 'channel' ? 'The channel ID' : 'The role ID'} is a number like 813192868906532905. Turn on Developer Mode in Discord, then right click it and Copy ID.`)
  }
  const cfg = updateConfig((c) => {
    if (patch.enabled !== undefined) c.discord.enabled = Boolean(patch.enabled)
    if (patch.channel !== undefined) c.discord.channel = patch.channel.trim()
    if (patch.roleId !== undefined) c.discord.roleId = patch.roleId.trim()
  })
  if (patch.enabled !== undefined || patch.channel !== undefined) sendDiscord()
  return cfg
})
handle('discord:token', (value: string | null) => {
  setSecret('botToken', typeof value === 'string' ? value : null)
  sendDiscord()
  return getConfig()
})
handle('discord:test', () => testDiscord())

handle('appUpdate:get', () => getAppUpdate())
handle('appUpdate:check', () => checkAppUpdate())
handle('appUpdate:download', () => downloadAppUpdate())
handle('appUpdate:install', () => {
  if (busy.downloading || serverBusy()) throw new Error('Wait for the download or server update to finish before restarting.')
  installAppUpdate()
})

const screenshots = process.argv.includes('--screenshots')
const demo = screenshots || process.argv.includes('--demo')

if (screenshots) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
}

if (headless) {
  runCli()
} else if (!demo && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })

  app.whenReady().then(() => {
    win = new BrowserWindow({
      width: screenshots ? 1280 : 1240,
      height: screenshots ? 820 : 800,
      minWidth: 980,
      minHeight: 640,
      backgroundColor: '#000000',
      title: 'FiveM Portal Check',
      icon: app.isPackaged ? undefined : join(app.getAppPath(), 'build/icon.png'),
      autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, additionalArguments: demo ? ['--portal-push-demo'] : [] }
    })

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) shell.openExternal(url)
      return { action: 'deny' }
    })
    // The window only ever shows the app. Without this, a file dropped on it opens with the app's API.
    win.webContents.on('will-navigate', (e) => e.preventDefault())

    if (screenshots) {
      const target = win
      target.setAlwaysOnTop(true)
      target.webContents.on('console-message', (e) => e.level === 'error' && console.error(`renderer: ${e.message}`))
      target.webContents.once('did-finish-load', () =>
        takeScreenshots(target)
          .catch((e) => console.error(e))
          .finally(() => app.quit())
      )
    } else if (!demo) {
      win.webContents.once('did-finish-load', () => {
        void syncMcp()
        setDownloadSink(sendDownload)
        onServerEvent(postServerEvent)
        sendDiscord()
        startAppUpdates((state) => win?.webContents.send('appUpdate:state', state))
        startServers(
          (state) => win?.webContents.send('servers:state', state),
          (p) => win?.webContents.send('servers:progress', p),
          () => busy.downloading
        )
      })
    }

    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else win.loadFile(join(__dirname, '../renderer/index.html'))
  })

  app.on('window-all-closed', () => app.quit())
}
