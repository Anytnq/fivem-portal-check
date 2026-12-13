import type { ConflictChoice, DownloadEntity, DownloadProgress, DownloadResult } from '../shared/types'
import { busy } from './busy'
import { listDownloadables, runDownloads } from './downloads'
import { log } from './log'
import { cancelServers, checkServers, downloadDirProblem, lastServerResults, linkServerScript, pickServerRows, serverBusy, serverState, updateServers } from './servers'
import { getConfig, updateConfig } from './store'

// Server checks and downloads started from outside the window (MCP tools, Discord commands), with the same locks as the window.

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))

let toWindow: (p: DownloadProgress) => void = () => undefined
/** Download progress of a run started here also shows on the Download page. */
export function setDownloadSink(fn: (p: DownloadProgress) => void): void {
  toWindow = fn
}

function free(): void {
  if (serverBusy()) throw new Error('Server scripts are being checked or updated. Wait for it to finish.')
  if (busy.downloading) throw new Error('A download is running. Wait for it to finish.')
}

export function serverStatus() {
  const s = serverState()
  return {
    folders: getConfig().servers.dirs,
    checking: s.checking,
    updating: s.updating,
    step: s.step,
    checkedAt: s.checkedAt,
    nextCheck: s.nextCheck,
    error: s.error,
    scripts: (s.scripts ?? []).map((r) => ({
      name: r.name,
      path: r.path,
      folder: r.folder,
      installed: r.version,
      portal: r.portalVersion,
      status: r.status,
      openCopy: !r.escrowed,
      asset: r.grantId === null ? null : { grantId: r.grantId, name: r.assetName, author: r.author, matchedBy: r.matchedBy },
      note: r.note,
      downloadedTo: r.downloadedTo
    })),
    lastUpdate: lastServerResults()
  }
}

/** A check that resolves when it ends. */
export function checkServersNow(): Promise<void> {
  free()
  return checkServers()
}

/** Starts a check and returns at once; the status shows when it ends. */
export function startServerCheck(): string {
  void checkServersNow().catch((e) => log('remote', `check failed: ${errorText(e)}`))
  return 'Check started.'
}

export function startServerUpdate(targets: string[] | 'outdated', source: 'mcp' | 'discord') {
  free()
  const { paths, skipped } = pickServerRows(targets)
  if (paths.length) void updateServers(paths, source).catch((e) => log('remote', `server download failed: ${errorText(e)}`))
  return { started: paths.map((p) => serverState().scripts?.find((s) => s.path === p)?.name ?? p), skipped }
}

export function cancelServerUpdate(): string {
  if (!serverState().updating) return 'No server download is running.'
  cancelServers()
  return 'Cancel asked; the current download stops.'
}

export async function linkServer(script: string, grantId: number | null): Promise<string> {
  const rows = serverState().scripts ?? []
  const found = rows.filter((s) => s.path === script || s.name.toLowerCase() === script.toLowerCase())
  if (found.length !== 1) throw new Error(found.length ? `${found.length} scripts have this name; give the full path.` : `${script} is not in your server folders.`)
  const grant = grantId === null ? null : serverState().grants.find((g) => g.id === grantId)
  if (grant === undefined) throw new Error(`Grant ${grantId} is not in your granted list. server_status shows the matched ones; check first if the list is old.`)
  updateConfig((c) => {
    if (grantId === null) delete c.servers.links[found[0].path]
    else c.servers.links[found[0].path] = grantId
  })
  await linkServerScript(grantId)
  return grant ? `${found[0].name} is linked to ${grant.name}.` : `${found[0].name} is matched automatically again.`
}

// ---------- Downloads ----------

interface DownloadJob {
  id: string
  list: DownloadEntity
  status: 'running' | 'done' | 'failed'
  startedAt: string
  items: Record<string, { name: string; status: DownloadProgress['status']; version?: string; message?: string }>
  result: DownloadResult | null
  error: string | null
}

let job: DownloadJob | null = null

const entityOf = (list: 'granted' | 'created'): DownloadEntity => (list === 'granted' ? 'asset-grants' : 'assets')

export async function downloadableAssets(list: 'granted' | 'created', search?: string, onlyUpdated?: boolean) {
  const q = search?.trim().toLowerCase()
  return (await listDownloadables(entityOf(list)))
    .filter((a) => (!q || a.name.toLowerCase().includes(q)) && (!onlyUpdated || a.updated))
    .map((a) => ({ id: a.entityId, name: a.name, author: a.author, version: a.version, updatedAt: a.updatedAt, receivedAt: a.receivedAt, updatedSinceLastDownload: a.updated, unavailable: a.unavailable }))
}

/** Downloads into the folder set on the Download page; taken folder names are all skipped or all replaced. */
export async function startDownload(list: 'granted' | 'created', assets: (number | string)[] | 'updated', onConflict: ConflictChoice, unzip?: boolean) {
  free()
  const { downloadDir, downloadExtract } = getConfig()
  if (!downloadDir) throw new Error('Pick a download folder on the Download page first.')
  const overlap = downloadDirProblem(downloadDir, getConfig().servers.dirs)
  if (overlap) throw new Error(overlap)
  const entity = entityOf(list)
  busy.downloading = true
  try {
    // The list read also tells runDownloads which keys exist.
    const all = await listDownloadables(entity)
    const picked =
      assets === 'updated'
        ? all.filter((a) => a.updated && !a.unavailable)
        : assets.map((x) => {
            const hit = all.filter((a) => (typeof x === 'number' ? a.entityId === x : a.name.toLowerCase() === x.toLowerCase()))
            if (hit.length !== 1) throw new Error(hit.length ? `${hit.length} assets are named ${x}; give its id.` : `${x} is not in the ${list} list.`)
            return hit[0]
          })
    if (!picked.length) throw new Error('Nothing to download.')
    const extract = unzip ?? downloadExtract
    const current: DownloadJob = { id: Date.now().toString(36), list: entity, status: 'running', startedAt: new Date().toISOString(), items: Object.fromEntries(picked.map((a) => [a.key, { name: a.name, status: 'running' }])), result: null, error: null }
    job = current
    busy.cancelDownloads = false
    log('remote', `download ${picked.length} ${list} -> ${downloadDir} extract=${extract} conflicts=${onConflict}`)
    const emit = (p: DownloadProgress): void => {
      toWindow(p)
      const item = current.items[p.key]
      if (item) current.items[p.key] = { ...item, status: p.status, version: p.version ?? item.version, message: p.message ?? item.message }
    }
    runDownloads(picked.map((a) => a.key), downloadDir, extract, emit, () => busy.cancelDownloads, async (conflicts) => Object.fromEntries(conflicts.map((c) => [c.id, onConflict])))
      .then((r) => {
        current.result = r
        current.status = 'done'
      })
      .catch((e) => {
        current.error = errorText(e)
        current.status = 'failed'
      })
      .finally(() => (busy.downloading = false))
    return { jobId: current.id, assets: picked.map((a) => a.name), folder: downloadDir, unzip: extract }
  } catch (e) {
    busy.downloading = false
    throw e
  }
}

export function downloadStatus() {
  if (!job) throw new Error('No download was started from here since the app opened.')
  return job
}

export function cancelDownload(): string {
  if (!busy.downloading) return 'No download is running.'
  busy.cancelDownloads = true
  return 'Cancel asked; the current file stops.'
}
