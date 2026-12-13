import { app, BrowserWindow, session } from 'electron'
import { createWriteStream, existsSync, readFileSync, writeFileSync } from 'fs'
import { rename, rm } from 'fs/promises'
import { join } from 'path'
import { Readable, Transform } from 'stream'
import { pipeline } from 'stream/promises'
import type { DownloadEntity, PortalAsset, PortalAssetDetail, PortalVersion } from '../shared/types'
import { headless, seal, unseal } from './headless'
import { log } from './log'

const API = 'https://portal-api.cfx.re/v1/'
// Headless, Chromium would keep the cookies unencrypted on disk (no keyring on a server), so the session
// lives in memory and is saved here with the service key instead.
const partition = headless ? 'cfx' : 'persist:cfx'
const jarFile = join(app.getPath('userData'), 'session.enc')

export class AuthError extends Error {}

let ses: Electron.Session | null = null

function cfxSession(): Electron.Session {
  if (ses) return ses
  ses = session.fromPartition(partition)
  // This session only shows login pages; they need no camera, location and so on.
  ses.setPermissionRequestHandler((_, __, callback) => callback(false))
  ses.setUserAgent(
    ses
      .getUserAgent()
      .replace(/\s?Electron\/\S+/, '')
      .replace(`${app.getName()}/${app.getVersion()}`, '')
      .replace(/\s{2,}/g, ' ')
  )
  return ses
}

/** Headless only: loads the saved session, then saves it again on every change. Call once, before any portal request. */
export async function openCookieJar(): Promise<void> {
  const s = cfxSession()
  if (existsSync(jarFile)) {
    const cookies = JSON.parse(unseal(readFileSync(jarFile, 'utf8'))) as Electron.Cookie[]
    for (const c of cookies) {
      await s.cookies
        .set({
          url: `https://${(c.domain ?? '').replace(/^\./, '')}${c.path ?? '/'}`,
          name: c.name,
          value: c.value,
          domain: c.hostOnly ? undefined : c.domain,
          path: c.path,
          secure: c.secure,
          httpOnly: c.httpOnly,
          expirationDate: c.expirationDate,
          sameSite: c.sameSite
        })
        .catch((e) => log('auth', `cookie ${c.name} not restored: ${e instanceof Error ? e.message : String(e)}`))
    }
  }
  let timer: NodeJS.Timeout | null = null
  s.cookies.on('changed', () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void saveCookieJar(), 500)
  })
}

export async function saveCookieJar(): Promise<void> {
  const cookies = await cfxSession().cookies.get({})
  writeFileSync(jarFile, seal(JSON.stringify(cookies)), { mode: 0o600 })
}

export function login(parent: BrowserWindow | null, interactive: boolean): Promise<boolean> {
  const win = new BrowserWindow({
    show: false,
    width: 520,
    height: 780,
    parent: parent ?? undefined,
    title: 'Cfx.re login',
    autoHideMenuBar: true,
    webPreferences: { session: cfxSession() }
  })

  return new Promise((resolve) => {
    let done = false
    let ssoRead = false

    const finish = (ok: boolean): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      log('auth', `in-app ${interactive ? 'interactive' : 'silent'} login ${ok ? 'finished' : 'failed'}`)
      if (!win.isDestroyed()) win.destroy()
      resolve(ok)
    }

    const timer = setTimeout(() => {
      if (interactive) win.show()
      else finish(false)
    }, 7000)

    const onNavigate = (_: unknown, url: string): void => {
      if (isLoggedInPortalUrl(url)) finish(true)
    }
    win.webContents.on('did-navigate', onNavigate)
    win.webContents.on('did-navigate-in-page', onNavigate)

    win.webContents.on('did-finish-load', async () => {
      const url = win.webContents.getURL()
      if (interactive && new URL(url).hostname === 'forum.cfx.re') {
        setTimeout(() => !done && !win.isDestroyed() && win.show(), 1500)
      }
      if (ssoRead || !url.startsWith(API)) return
      ssoRead = true
      try {
        const body = JSON.parse(await win.webContents.executeJavaScript('document.body.innerText'))
        win.loadURL(body.url)
      } catch {
        finish(false)
      }
    })

    win.on('closed', () => finish(false))
    win.loadURL(API + 'auth/discourse?return=')
  })
}

export async function logout(): Promise<void> {
  await cfxSession().clearStorageData()
  if (headless) await rm(jarFile, { force: true })
}

function hiddenWindow(): BrowserWindow {
  // Headless, a normal window crashes Chromium; an offscreen one needs no display.
  return new BrowserWindow({ show: false, webPreferences: { session: cfxSession(), backgroundThrottling: false, offscreen: headless } })
}

function isLoggedInPortalUrl(url: string): boolean {
  const u = new URL(url)
  return u.hostname === 'portal.cfx.re' && u.pathname !== '/authenticate' && u.pathname !== '/login'
}

export async function getSsoUrl(): Promise<string> {
  const win = hiddenWindow()
  try {
    await win.loadURL(API + 'auth/discourse?return=')
    const body = JSON.parse(await win.webContents.executeJavaScript('document.body.innerText'))
    if (typeof body.url !== 'string') throw new Error('The portal did not return a login link')
    log('auth', 'sso link created in app session')
    return body.url
  } finally {
    win.destroy()
  }
}

export function completeSso(sso: string, sig: string): Promise<boolean> {
  const win = hiddenWindow()
  return new Promise((resolve) => {
    const finish = (ok: boolean, reason: string): void => {
      clearTimeout(timer)
      log('auth', `sso exchange ${ok ? 'finished' : 'failed'}: ${reason}`)
      if (!win.isDestroyed()) win.destroy()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false, 'portal stayed on /authenticate for 20 s'), 20000)
    const onNavigate = (_: unknown, url: string): void => {
      if (isLoggedInPortalUrl(url)) finish(true, `redirected to ${new URL(url).pathname}`)
    }
    win.webContents.on('did-navigate', onNavigate)
    win.webContents.on('did-navigate-in-page', onNavigate)
    win.loadURL(`https://portal.cfx.re/authenticate?return=&sso=${encodeURIComponent(sso)}&sig=${encodeURIComponent(sig)}`)
  })
}

async function hasForumSession(): Promise<boolean> {
  const cookies = await cfxSession().cookies.get({ name: '_t' })
  return cookies.some((c) => (c.domain ?? '').includes('forum.cfx.re'))
}

async function hasPortalCookies(): Promise<boolean> {
  const cookies = await cfxSession().cookies.get({})
  return cookies.some((c) => (c.domain ?? '').replace(/^\./, '').endsWith('cfx.re'))
}

async function rawRequest(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let payload: BodyInit | undefined
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  const started = Date.now()
  const res = await cfxSession().fetch(API + path, { method, headers, body: payload, credentials: 'include' })
  log('api', `${method} ${path.split('?')[0]} -> ${res.status} (${Date.now() - started} ms)`)
  return res
}

/** Cfx.re's Akamai edge answering for the portal: it refuses a session it takes for a bot, usually after many requests in a short time. */
function edgeBlocked(res: Response, text: string): boolean {
  return /akamai/i.test(res.headers.get('server') ?? '') || /<title>\s*Access Denied\s*<\/title>/i.test(text)
}

export const edgeBlockedMessage =
  "Cfx.re's firewall refused this request. If the same thing works on portal.cfx.re, the portal changed how it is called and this app needs an update; otherwise wait a while and try again."

function describe(res: Response, text: string): string {
  if (edgeBlocked(res, text)) return 'blocked by the Cfx.re firewall'
  if (res.headers.get('cf-mitigated') || /<title>Just a moment|cf-browser-verification|challenge-platform/i.test(text)) {
    return 'Cloudflare blocked the request'
  }
  try {
    const json = JSON.parse(text)
    return json.message ?? json.error ?? (json.errors ? JSON.stringify(json.errors) : text.slice(0, 300))
  } catch {
    return text.replace(/\s+/g, ' ').slice(0, 300) || 'empty response'
  }
}

let reloginPromise: Promise<boolean> | null = null

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!(await hasPortalCookies())) throw new AuthError('Log in to the Cfx.re portal first.')
  let res = await rawRequest(method, path, body)
  let text = await res.text()

  // A firewall refusal is not a session problem, and logging in again would only add requests.
  if ((res.status === 401 || res.status === 403) && !edgeBlocked(res, text) && (await hasForumSession())) {
    reloginPromise ??= login(null, false).finally(() => (reloginPromise = null))
    if (await reloginPromise) {
      res = await rawRequest(method, path, body)
      text = await res.text()
    }
  }

  if (res.ok) return (text ? JSON.parse(text) : {}) as T

  const detail = describe(res, text)
  log('api', `${method} ${path.split('?')[0]} failed ${res.status}: ${detail} | server=${res.headers.get('server')} cf-ray=${res.headers.get('cf-ray')} type=${res.headers.get('content-type')}`)
  if (edgeBlocked(res, text)) throw new Error(edgeBlockedMessage)
  if (res.status === 401 || res.status === 403) throw new AuthError(`The portal rejected the session (HTTP ${res.status}: ${detail}).`)
  throw new Error(`Portal ${method} ${path.split('?')[0]} failed (${res.status}): ${detail}`)
}

export async function checkAuth(): Promise<{ ok: boolean; reason: string | null }> {
  try {
    await request('GET', 'me/assets?search=&sort=asset.name&direction=asc')
    return { ok: true, reason: null }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, reason: e.message }
    throw e
  }
}

export async function listAssets(search: string): Promise<PortalAsset[]> {
  const data = await request<{ items: PortalAsset[] }>('GET', `me/assets?search=${encodeURIComponent(search)}&sort=asset.name&direction=asc`)
  return data.items.map((a) => ({ id: a.id, name: a.name }))
}

export function assetDetail(id: number): Promise<PortalAssetDetail> {
  return request<PortalAssetDetail>('GET', `assets/${id}`)
}

export interface CreatedAsset {
  id: number
  name: string
  updated_at?: string
  is_disabled?: boolean
  versions?: PortalVersion[]
}

/** In the list, versions carry only id, state and packs; the single grant has the full versions. */
export interface GrantedAsset {
  grant_id: number
  updated_since_last_download?: boolean
  received_at?: string
  updated_at?: string
  asset: { name: string; author?: string; is_disabled?: boolean; versions?: PortalVersion[] }
}

export const grantDetail = (id: number): Promise<GrantedAsset> => request<GrantedAsset>('GET', `asset-grants/${id}`)

/** Both lists come in pages; the portal website asks for one page at a time. */
/** A list read that retries when the portal times out (it answers 500 after about 10 seconds when busy). */
async function readPage(path: string): Promise<Record<string, unknown>> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request<Record<string, unknown>>('GET', path)
    } catch (e) {
      if (attempt >= 3 || e instanceof AuthError || !/failed \(5\d\d\)/.test(String(e))) throw e
      await new Promise((r) => setTimeout(r, attempt * 2000))
    }
  }
}

// The portal website's own order for these lists; the app sorts them again for display.
async function allPages<T>(path: string, key: 'items' | 'grants'): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; ; page++) {
    const data = await readPage(`${path}?page=${page}&search=&sort=asset.updated_at&direction=desc`)
    out.push(...((data[key] as T[] | undefined) ?? []))
    const pages = typeof data.page_count === 'number' ? data.page_count : 1
    if (page >= pages || page >= 100) return out
  }
}

export const listCreatedAssets = (): Promise<CreatedAsset[]> => allPages<CreatedAsset>('me/assets', 'items')
export const listGrantedAssets = (): Promise<GrantedAsset[]> => allPages<GrantedAsset>('me/asset-grants', 'grants')

/** A short-lived link to the encrypted zip of one pack. */
export async function packDownloadUrl(entity: DownloadEntity, entityId: number, versionId: number, packId: number): Promise<string> {
  const res = await request<{ url?: unknown }>('GET', `${entity}/${entityId}/versions/${versionId}/packs/${packId}/download`)
  if (typeof res.url !== 'string' || !res.url.startsWith('https://')) throw new Error('The portal did not return a download link')
  return res.url
}

/** Streams a download link to disk. The file appears under its name only when it is complete. */
export async function fetchToFile(url: string, file: string, onProgress: (received: number, total: number) => void, cancelled: () => boolean): Promise<number> {
  const abort = new AbortController()
  const res = await cfxSession().fetch(url, { signal: abort.signal })
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`)
  const total = Number(res.headers.get('content-length')) || 0
  const part = `${file}.part`
  let received = 0
  let last = 0
  const counter = new Transform({
    transform(chunk: Buffer, _, done) {
      if (cancelled()) {
        abort.abort()
        return done(new Error('Download cancelled.'))
      }
      received += chunk.length
      if (Date.now() - last > 200) {
        last = Date.now()
        onProgress(received, total)
      }
      done(null, chunk)
    }
  })
  try {
    await pipeline(Readable.fromWeb(res.body as import('stream/web').ReadableStream), counter, createWriteStream(part))
    await rename(part, file)
  } catch (e) {
    await rm(part, { force: true })
    throw e
  }
  onProgress(received, total)
  return received
}

/** Asks the portal to convert a version for GTA V Enhanced, as its Upgrade button does. */
export function upgradeVersion(id: number, versionId: number): Promise<unknown> {
  return request('POST', `assets/${id}/versions/${versionId}/upgrade`, { target: 'gta5enhanced' })
}
