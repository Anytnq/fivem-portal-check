import { randomUUID } from 'crypto'
import { app } from 'electron'
import { existsSync, realpathSync } from 'fs'
import { mkdir, readFile, rename, rm } from 'fs/promises'
import { homedir } from 'os'
import { basename, dirname, join, parse, relative, resolve } from 'path'
import type { GrantChoice, PortalVersion, ServerEvent, ServerProgress, ServerScript, ServerState, ServerUpdateResult, ServerUpdateSource } from '../shared/types'
import { compareVersions, pickVersion } from '../shared/version'
import { extractZip, isInside, pickPack, safeName } from './archive'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { log } from './log'
import { readManifestVersion } from './manifest'
import { AuthError, edgeBlockedMessage, fetchToFile, grantDetail, listGrantedAssets, packDownloadUrl } from './portal'
import { findResources } from './scripts'
import { getConfig } from './store'

/** A granted asset as the list shows it. The list leaves version numbers out, so those are read per grant. */
interface Grant extends GrantChoice {
  updatedAt: string | null
  disabled: boolean
}

/** What the app installed into a script folder, so the next check does not rest on fxmanifest alone. */
interface Installed {
  grantId: number
  versionId: number
  version: string
  /** The fxmanifest version right after the install; a different one means the folder was replaced by hand. */
  manifest: string | null
  at: string
}

/** A new version the app downloaded for a script; the team installs it on the server by hand. */
interface Downloaded {
  grantId: number
  versionId: number
  version: string
  folder: string
  /** fxmanifest of this script in the download, and of the server copy when it was downloaded: once the server shows the first and not the second, it was installed. */
  manifest: string | null
  before: string | null
}

interface Saved {
  grants: Grant[]
  /** A grant's versions, read again only when the grant's updated_at changes. */
  versions: Record<string, { updatedAt: string | null; versions: PortalVersion[] }>
  /** Installs by older versions of the app, and downloads seen installed since. */
  installed: Record<string, Installed>
  downloaded: Record<string, Downloaded>
  checkedAt: string | null
}

interface Local {
  path: string
  name: string
  server: string
  folder: string
  version: string | null
  escrowed: boolean
}

const stateFile = join(app.getPath('userData'), 'server-updates.json')
const saved: Saved = { grants: [], versions: {}, installed: {}, downloaded: {}, checkedAt: null, ...readJsonFile<Partial<Saved>>(stateFile) }
const save = (): void => writeJsonFile(stateFile, saved)

let local: Local[] | null = null
let scripts: ServerScript[] | null = null
let checking = false
let updating = false
let cancelled = false
let lastError: string | null = null
/** What a running check or update is doing, for the window. */
let step: string | null = null
let nextCheck: number | null = null
let timer: NodeJS.Timeout | null = null
let emitState: (s: ServerState) => void = () => undefined
let emitProgress: (p: ServerProgress) => void = () => undefined
let otherBusy: () => boolean = () => false
let emitEvent: (e: ServerEvent) => void = () => undefined
/** The results of the last update run, for server_status. */
let lastResults: { source: ServerUpdateSource; at: string; results: ServerUpdateResult[] } | null = null
/** path@version pairs already announced as outdated, so a check posts only what is new. */
// ponytail: in memory, so a restart announces the open updates once more; persist it if that gets noisy.
const announced = new Set<string>()
/** Script path to the version id whose download failed. Automatic runs skip that pair, so a broken zip is not downloaded again every interval. */
const failedInstalls = new Map<string, number>()

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const normalize = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const comparable = (v: string | null): v is string => v !== null && /^v?\d+(\.\d+){0,3}(-(b|beta|rc)\d*)?$/i.test(v.trim())
const bare = (v: string): string => v.trim().replace(/^v/i, '')

export const serverBusy = (): boolean => checking || updating

export const lastServerResults = (): typeof lastResults => lastResults

/** Who hears about new outdated scripts and finished updates (the Discord bot). */
export function onServerEvent(cb: (e: ServerEvent) => void): void {
  emitEvent = cb
}

/** Rows of the last scan for a download started outside the window: by folder name or path, or every outdated one. */
export function pickServerRows(targets: string[] | 'outdated'): { paths: string[]; skipped: { name: string; reason: string }[] } {
  const rows = scripts ?? []
  const skipped: { name: string; reason: string }[] = []
  const picked: ServerScript[] = []
  if (targets === 'outdated') picked.push(...rows.filter((s) => s.status === 'outdated'))
  else
    for (const t of targets) {
      const found = rows.filter((s) => s.path === t || s.name.toLowerCase() === t.toLowerCase())
      if (found.length === 1) picked.push(found[0])
      else skipped.push({ name: t, reason: found.length ? `${found.length} scripts have this name; give the full path` : 'not in your server folders' })
    }
  const paths: string[] = []
  for (const s of picked) {
    if (s.grantId === null) skipped.push({ name: s.name, reason: 'not linked to a granted asset' })
    else paths.push(s.path)
  }
  return { paths, skipped }
}

export function serverState(): ServerState {
  return {
    scripts,
    grants: saved.grants.map(({ id, name, author }) => ({ id, name, author })).sort((a, b) => a.name.localeCompare(b.name)),
    checking,
    updating,
    step,
    checkedAt: saved.checkedAt,
    nextCheck: nextCheck ? new Date(nextCheck).toISOString() : null,
    error: lastError
  }
}

const publish = (): void => emitState(serverState())

function real(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    // A folder that does not exist yet: resolve the part that does, so it compares with resolved folders.
    const abs = resolve(path)
    return dirname(abs) === abs ? abs : join(real(dirname(abs)), basename(abs))
  }
}

export function serverDirProblem(dir: string, existing: string[]): string | null {
  const d = real(dir)
  if (parse(d).root === d) return 'A whole drive can not be a server folder.'
  for (const kept of [homedir(), app.getPath('userData'), app.getPath('desktop'), app.getPath('documents'), app.getPath('downloads')]) {
    if (real(kept) === d) return `${d} can not be a server folder. Pick the folder that holds your resources.`
  }
  if (existsSync(join(d, 'fxmanifest.lua'))) return `${basename(d)} is a single resource. Pick the folder that holds your resources.`
  const overlap = existing.find((e) => isInside(e, d) || isInside(d, e))
  if (overlap) return `${d} overlaps ${overlap}, which is already on the list.`
  return null
}

export { real as realServerDir }

/** The download folder must lie outside every server folder, so nothing the app writes lands in the server. */
export function downloadDirProblem(download: string | null, dirs: string[]): string | null {
  if (!download) return null
  const d = real(download)
  // Both sides resolved: a hand-edited config or a short Windows path (RUNNER~1) must not slip past.
  const server = dirs.map(real).find((s) => isInside(s, d) || isInside(d, s))
  return server ? `The download folder ${d} and the server folder ${server} overlap. Pick a download folder outside your server folders.` : null
}

async function scanLocal(dirs: string[]): Promise<Local[]> {
  const out: Local[] = []
  for (const server of dirs) {
    if (!existsSync(server)) continue
    const found: string[] = []
    await findResources(server, 0, found)
    for (const path of found) {
      if (path === server) continue
      out.push({
        path,
        name: basename(path),
        server,
        folder: relative(server, dirname(path)),
        version: await readManifestVersion(path).catch(() => null),
        escrowed: existsSync(join(path, '.fxap'))
      })
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** Which asset the Download page unpacked each folder from, when it unpacked into this server. */
async function unzippedOwners(dirs: string[]): Promise<Map<string, number>> {
  const owners = new Map<string, number>()
  for (const dir of dirs) {
    try {
      const data = JSON.parse(await readFile(join(dir, '.portal-push-unzipped.json'), 'utf8')) as Record<string, string>
      for (const [name, key] of Object.entries(data)) {
        const m = /^asset-grants:(\d+)$/.exec(String(key))
        if (m) owners.set(join(dir, name), Number(m[1]))
      }
    } catch {
      // Most folders have none.
    }
  }
  return owners
}

/** A hand link first, then what the app installed there, then what the Download page unpacked, then the name. */
async function build(list: Local[]): Promise<ServerScript[]> {
  const { links } = getConfig().servers
  const byId = new Map(saved.grants.map((g) => [g.id, g]))
  const byName = new Map<string, Grant[]>()
  for (const g of saved.grants) byName.set(normalize(g.name), [...(byName.get(normalize(g.name)) ?? []), g])
  const owners = await unzippedOwners([...new Set(list.map((l) => dirname(l.path)))])

  return list.map((l): ServerScript => {
    // Before the granted list was ever read, nothing can be matched or called missing yet.
    if (!saved.grants.length && !saved.checkedAt) return { ...l, grantId: null, assetName: null, author: null, matchedBy: null, portalVersion: null, status: 'unknown', note: 'Not checked yet.', downloadedTo: null }
    let grant: Grant | undefined
    let note: string | null = null
    const [matchedBy, known]: [ServerScript['matchedBy'], number | undefined] =
      links[l.path] !== undefined
        ? ['link', links[l.path]]
        : saved.installed[l.path]
          ? ['installed', saved.installed[l.path].grantId]
          : owners.has(l.path)
            ? ['download', owners.get(l.path)]
            : ['name', undefined]
    if (known !== undefined) {
      grant = byId.get(known)
      if (!grant) note = 'The linked asset is no longer granted to you.'
    } else {
      const same = byName.get(normalize(l.name)) ?? []
      if (same.length === 1) grant = same[0]
      else if (same.length > 1) note = `${same.length} granted assets have this name. Link the right one.`
    }
    const row: ServerScript = { ...l, grantId: grant?.id ?? null, assetName: grant?.name ?? null, author: grant?.author ?? null, matchedBy: grant ? matchedBy : null, portalVersion: null, status: 'unmatched', note, downloadedTo: null }
    if (!grant) return row
    if (grant.disabled) return { ...row, status: 'unknown', note: 'Disabled on the portal.' }
    const cached = saved.versions[grant.id]
    if (!cached) return { ...row, status: 'unknown', note: 'Not checked yet.' }
    const latest = pickVersion(cached.versions)
    if (!latest) return { ...row, status: 'unknown', note: 'No active version on the portal.' }
    row.portalVersion = latest.version

    const dl = saved.downloaded[l.path]
    // The team installed the download: from now on the version is known even if fxmanifest does not compare.
    // ponytail: build() writes this record; it is saved with the next check or download.
    if (dl && dl.grantId === grant.id && dl.manifest !== null && dl.manifest === l.version && dl.before !== l.version) {
      saved.installed[l.path] = { grantId: dl.grantId, versionId: dl.versionId, version: dl.version, manifest: l.version, at: new Date().toISOString() }
      delete saved.downloaded[l.path]
    }
    const rec = saved.installed[l.path]
    if (rec && rec.grantId === grant.id && rec.manifest === l.version) row.status = rec.versionId === latest.id ? 'latest' : 'outdated'
    else if (comparable(l.version) && comparable(latest.version)) row.status = compareVersions(bare(l.version), bare(latest.version)) >= 0 ? 'latest' : 'outdated'
    else
      return {
        ...row,
        status: 'unknown',
        note: `${l.version ? `${l.version} and ${latest.version} can not be compared` : 'fxmanifest.lua has no version'}. Download it once and install it; the app tracks it from then on.`
      }

    if (row.status === 'outdated' && dl?.grantId === grant.id && dl.versionId === latest.id) {
      row.status = 'downloaded'
      row.downloadedTo = dl.folder
      row.note = `Downloaded to ${dl.folder}. Install it on the server; the next check sees it.`
    }
    return row
  })
}

/** A grant's versions with their numbers; read from the portal only when the grant changed since the last read. */
async function grantVersions(grant: Grant): Promise<{ versions: PortalVersion[]; read: boolean }> {
  const cached = saved.versions[grant.id]
  // Without updated_at a change can not be seen, so such a grant is read every time.
  if (cached && grant.updatedAt !== null && cached.updatedAt === grant.updatedAt) return { versions: cached.versions, read: false }
  const versions = ((await grantDetail(grant.id)).asset.versions ?? []).map((v) => ({
    id: v.id,
    version: v.version,
    state: v.state,
    created_at: v.created_at,
    changelog: '',
    is_release_candidate: v.is_release_candidate,
    packs: v.packs
  }))
  saved.versions[grant.id] = { updatedAt: grant.updatedAt, versions }
  return { versions, read: true }
}

/** Reads the folders again without asking the portal. */
export async function rescanServers(): Promise<void> {
  local = await scanLocal(getConfig().servers.dirs)
  scripts = await build(local)
  publish()
}

/**
 * One list read, then one read per matched grant that changed since the last check, one after another.
 * The portal's firewall refuses an app that asks too much, so nothing else is read.
 */
export async function checkServers(): Promise<void> {
  if (checking || updating) throw new Error('Server scripts are already being checked or updated.')
  checking = true
  lastError = null
  publish()
  try {
    step = 'Reading your server folders'
    publish()
    local = await scanLocal(getConfig().servers.dirs)
    if (!scripts) scripts = await build(local)
    step = 'Reading the granted list'
    publish()
    saved.grants = (await listGrantedAssets()).map((g) => ({
      id: g.grant_id,
      name: g.asset.name,
      author: g.asset.author ?? null,
      updatedAt: g.updated_at ?? null,
      disabled: Boolean(g.asset.is_disabled)
    }))
    const ids = new Set(saved.grants.map((g) => g.id))
    for (const id of Object.keys(saved.versions)) if (!ids.has(Number(id))) delete saved.versions[id]

    scripts = await build(local)
    const matched = new Set(scripts.map((s) => s.grantId).filter((id): id is number => id !== null))
    const stale = saved.grants.filter((g) => matched.has(g.id) && !g.disabled && (g.updatedAt === null || saved.versions[g.id]?.updatedAt !== g.updatedAt))
    let reads = 0
    for (const grant of stale) {
      step = `Reading versions, ${reads + 1} of ${stale.length}`
      publish()
      if (reads) await wait(1000)
      await grantVersions(grant)
      reads++
      // Rows fill in as their versions arrive, so a long first check shows its progress.
      scripts = await build(local)
    }
    saved.checkedAt = new Date().toISOString()
    log('servers', `checked ${local.length} scripts, ${matched.size} matched, ${reads} grants read`)
    const fresh = scripts.filter((s) => s.status === 'outdated' && !announced.has(`${s.path}@${s.portalVersion}`))
    for (const s of fresh) announced.add(`${s.path}@${s.portalVersion}`)
    if (fresh.length) emitEvent({ kind: 'outdated', scripts: fresh })
  } catch (e) {
    lastError = e instanceof AuthError ? 'Log in to check the portal.' : errorText(e)
    throw e
  } finally {
    if (local) scripts = await build(local).catch(() => scripts)
    checking = false
    step = null
    save()
    publish()
  }
}

/**
 * Downloads the newest version of a script's asset, unpacked, to <download folder>/server-updates/<asset>/<version>.
 * The server folder is only read: the team installs the new version by hand. Other scripts of the same asset get the
 * same download. Returns the script paths it covers.
 */
async function fetchUpdate(row: ServerScript): Promise<string[]> {
  const root = getConfig().downloadDir
  if (!root) throw new Error('Set a download folder first (Download page, or downloadDir in config.json).')
  const overlap = downloadDirProblem(root, getConfig().servers.dirs)
  if (overlap) throw new Error(overlap)
  const grant = saved.grants.find((g) => g.id === row.grantId)
  if (!grant) throw new Error('Not linked to a granted asset.')
  const version = pickVersion((await grantVersions(grant)).versions)
  if (!version) throw new Error('No active version on the portal.')
  const pack = pickPack(version.packs)
  if (!pack) throw new Error('This version has no download.')

  const target = join(root, 'server-updates', safeName(grant.name), safeName(version.version))
  const tmp = join(root, 'server-updates', '.tmp')
  await mkdir(tmp, { recursive: true })
  const id = randomUUID()
  const zip = join(tmp, `${id}.zip`)
  const out = join(tmp, id)
  try {
    emitProgress({ path: row.path, status: 'running', message: `Downloading ${version.version}`, progress: 0 })
    const url = await packDownloadUrl('asset-grants', grant.id, version.id, pack.id)
    await fetchToFile(url, zip, (received, total) => emitProgress({ path: row.path, status: 'running', message: `Downloading ${version.version}`, progress: total ? received / total : undefined }), () => cancelled)
    if (cancelled) throw new Error('Cancelled.')
    emitProgress({ path: row.path, status: 'running', message: 'Unpacking' })
    await extractZip(zip, out)
    // The same version again replaces its own folder only.
    await rm(target, { recursive: true, force: true })
    await mkdir(dirname(target), { recursive: true })
    await rename(out, target)

    const found: string[] = []
    await findResources(target, 0, found)
    const covered = (scripts ?? []).filter((s) => s.path === row.path || (s.grantId === grant.id && s.status === 'outdated'))
    for (const s of covered) {
      const copy = found.find((f) => basename(f).toLowerCase() === s.name.toLowerCase())
      saved.downloaded[s.path] = { grantId: grant.id, versionId: version.id, version: version.version, folder: target, manifest: copy ? await readManifestVersion(copy).catch(() => null) : null, before: s.version }
      emitProgress({ path: s.path, status: 'done', message: `Downloaded ${version.version} to ${target}` })
    }
    save()
    log('servers', `${grant.name} ${version.version} downloaded to ${target} for ${covered.map((s) => s.name).join(', ')}`)
    return covered.map((s) => s.path)
  } finally {
    await rm(zip, { force: true })
    await rm(out, { recursive: true, force: true })
  }
}

/** Downloads the new versions of scripts one after another. A firewall refusal or a lost session stops the rest. */
export async function updateServers(paths: string[], source: ServerUpdateSource = 'app'): Promise<{ done: number; failed: number; results: ServerUpdateResult[] }> {
  if (checking || updating) throw new Error('Server scripts are already being checked or updated.')
  updating = true
  cancelled = false
  lastError = null
  publish()
  let done = 0
  let failed = 0
  const handled = new Set<string>()
  const results: ServerUpdateResult[] = []
  try {
    // Leftovers of a run that crashed or was stopped.
    const root = getConfig().downloadDir
    if (root) await rm(join(root, 'server-updates', '.tmp'), { recursive: true, force: true }).catch(() => undefined)
    // The script named like its asset goes first; the other scripts of that asset share its download.
    const named = (p: string): number => {
      const s = scripts?.find((r) => r.path === p)
      return s?.assetName && normalize(s.assetName) === normalize(s.name) ? 0 : 1
    }
    const order = [...paths].sort((a, b) => named(a) - named(b))
    for (const [i, path] of order.entries()) {
      if (cancelled) break
      if (handled.has(path)) continue
      step = `Downloading ${i + 1} of ${order.length}`
      publish()
      const row = scripts?.find((s) => s.path === path)
      if (!row?.grantId) continue
      const latest = pickVersion(saved.versions[row.grantId]?.versions)
      try {
        for (const p of await fetchUpdate(row)) handled.add(p)
        failedInstalls.delete(path)
        done++
        const dl = saved.downloaded[path]
        results.push({ path, name: row.name, ok: true, message: `${row.version ?? '?'} → ${dl?.version ?? latest?.version ?? '?'}, in ${dl?.folder ?? '?'}` })
      } catch (e) {
        results.push({ path, name: row.name, ok: false, message: errorText(e) })
        if (latest && !cancelled) failedInstalls.set(path, latest.id)
        failed++
        emitProgress({ path, status: 'error', message: errorText(e) })
        log('servers', `${row.name} download failed: ${errorText(e)}`)
        if (e instanceof AuthError || errorText(e) === edgeBlockedMessage) {
          lastError = e instanceof AuthError ? 'Log in to download.' : edgeBlockedMessage
          break
        }
      }
    }
  } finally {
    updating = false
    step = null
    local = await scanLocal(getConfig().servers.dirs).catch(() => local)
    if (local) scripts = await build(local).catch(() => scripts)
    publish()
    if (results.length) {
      lastResults = { source, at: new Date().toISOString(), results }
      emitEvent({ kind: 'updated', source, results })
    }
  }
  return { done, failed, results }
}

export function cancelServers(): void {
  cancelled = true
}

/** Links a script to a granted asset by hand (or back to automatic with null) and reads that asset's versions if needed. */
export async function linkServerScript(grantId: number | null): Promise<void> {
  const grant = grantId === null ? undefined : saved.grants.find((g) => g.id === grantId)
  if (grant && !grant.disabled && !checking && !updating) {
    await grantVersions(grant)
    save()
  }
  if (local) scripts = await build(local)
  publish()
}

async function tick(): Promise<void> {
  timer = null
  nextCheck = null
  // Our own check (the one the page started) ends soon; a download may take longer.
  if (serverBusy()) return rearmServers(15_000)
  if (otherBusy()) return rearmServers(2 * 60_000)
  try {
    // A check that just finished is fresh enough; another list read would only add requests.
    if (!saved.checkedAt || Date.now() - Date.parse(saved.checkedAt) > 60_000) await checkServers()
    // Only downloads: nothing on the server changes, so every outdated matched script is safe to fetch.
    const due = (scripts ?? []).filter((s) => s.status === 'outdated' && s.grantId !== null && failedInstalls.get(s.path) !== pickVersion(saved.versions[s.grantId]?.versions)?.id)
    if (due.length) {
      log('servers', `automatic download of ${due.map((s) => s.name).join(', ')}`)
      await updateServers(due.map((s) => s.path), 'auto')
    }
  } catch (e) {
    log('servers', `automatic run failed: ${errorText(e)}`)
  }
  rearmServers()
}

/** Plans the next automatic run from the settings; with auto off, none. */
export function rearmServers(delay?: number): void {
  if (timer) clearTimeout(timer)
  timer = null
  nextCheck = null
  const { auto, dirs, interval } = getConfig().servers
  if (auto && dirs.length) {
    const ms = delay ?? interval * 60_000
    nextCheck = Date.now() + ms
    timer = setTimeout(tick, ms)
  }
  publish()
}

export function startServers(state: (s: ServerState) => void, progress: (p: ServerProgress) => void, busy: () => boolean): void {
  emitState = state
  emitProgress = progress
  otherBusy = busy
  rescanServers().catch((e) => log('servers', `scan failed: ${errorText(e)}`))
  rearmServers(60_000)
}
