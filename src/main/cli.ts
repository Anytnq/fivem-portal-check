import { spawnSync } from 'child_process'
import { app } from 'electron'
import { createInterface } from 'readline'
import { busy } from './busy'
import { postServerEvent, syncDiscord } from './discord'
import { command, keyFile, loadKey } from './headless'
import { log } from './log'
import { mcpUrl, syncMcp } from './mcp/service'
import { checkAuth, completeSso, getSsoUrl, logout, openCookieJar, saveCookieJar } from './portal'
import { mcpToken, setSecret } from './secrets'
import { onServerEvent, startServers } from './servers'
import { getConfig } from './store'

const help = `FiveM Portal Check for a server without a screen.

  serve            Check for new script versions and download them, run the Discord bot and the MCP server (the systemd service runs this)
  login            Log in to the Cfx.re Portal with a link you open in your own browser
  logout           Forget the portal session
  discord-token    Save the Discord bot token, read from stdin
  mcp-token        Print the MCP bearer token; --rotate makes a new one

Settings are in ${app.getPath('userData')}/config.json; restart the service after changing them.
Every command but mcp-token needs the service stopped first.`

const out = (line = ''): void => void process.stdout.write(line + '\n')

async function ask(question: string): Promise<string> {
  process.stdout.write(question)
  // The async iterator keeps lines that arrived before it was read, so piped input works too.
  const rl = createInterface({ input: process.stdin, terminal: false })
  for await (const line of rl) {
    rl.close()
    return line.trim()
  }
  return ''
}

async function login(): Promise<void> {
  const url = await getSsoUrl()
  out('1. Open this link in a browser on your own computer and log in to the Cfx.re forum:')
  out()
  out(url)
  out()
  out('2. The browser then goes to portal.cfx.re/authenticate. That page can show an error, that is fine.')
  out('   Copy the whole address from the address bar.')
  out()
  const pasted = await ask('3. Paste the address here: ')
  let sso: string | null = null
  let sig: string | null = null
  try {
    const u = new URL(pasted)
    if (u.hostname === 'portal.cfx.re' && u.pathname === '/authenticate') {
      sso = u.searchParams.get('sso')
      sig = u.searchParams.get('sig')
    }
  } catch {
    // Reported below.
  }
  if (!sso || !sig) throw new Error('That is not the portal.cfx.re/authenticate address with sso and sig in it. Run login again.')
  if (!(await completeSso(sso, sig))) throw new Error('The portal did not accept the login. The link works once and for a few minutes: run login again.')
  const auth = await checkAuth()
  if (!auth.ok) throw new Error(auth.reason ?? 'Logged in, but the portal API does not answer yet.')
  await saveCookieJar()
  out('Logged in. Start the service again: sudo systemctl start fivem-portal-check')
}

async function serve(): Promise<void> {
  const auth = await checkAuth().catch((e) => ({ ok: false, reason: e instanceof Error ? e.message : String(e) }))
  log('headless', auth.ok ? 'portal session ok' : `not logged in to the portal: ${auth.reason ?? 'run fivem-portal-check login'}`)
  const mcp = await syncMcp()
  log('headless', mcp.running ? `MCP server on ${mcp.url}` : `MCP server off${mcp.error ? `: ${mcp.error}` : ''}`)
  onServerEvent(postServerEvent)
  syncDiscord((s) => log('headless', `discord ${s.status}${s.bot ? ` as ${s.bot}` : ''}${s.error ? `: ${s.error}` : ''}`))
  const { dirs, auto, interval } = getConfig().servers
  log('headless', `${dirs.length} server folder(s), automatic downloads ${auto ? `every ${interval} min` : 'off'}, download folder ${getConfig().downloadDir ?? 'not set'}`)
  startServers(
    () => undefined,
    () => undefined,
    () => busy.downloading
  )
}

async function run(): Promise<void> {
  if (command === 'help') return out(help)
  try {
    loadKey(keyFile())
  } catch (e) {
    throw new Error(`Key: ${e instanceof Error ? e.message : String(e)}`)
  }
  if (command === 'mcp-token') {
    const rotate = process.argv.includes('--rotate')
    if (rotate && !app.requestSingleInstanceLock()) throw new Error('Stop the service first: sudo systemctl stop fivem-portal-check')
    out(mcpToken(rotate))
    if (!rotate) out(`URL: ${mcpUrl(getConfig().mcp.port)}`)
    return
  }
  if (!app.requestSingleInstanceLock()) throw new Error(command === 'serve' ? 'Already running.' : 'Stop the service first: sudo systemctl stop fivem-portal-check')
  if (command === 'discord-token') {
    const token = await ask(process.stdin.isTTY ? 'Bot token (empty removes it): ' : '')
    setSecret('botToken', token || null)
    return out(token ? 'Saved.' : 'Removed.')
  }
  await app.whenReady()
  await openCookieJar()
  if (command === 'logout') {
    await logout()
    return out('Logged out.')
  }
  if (command === 'login') return login()
  return serve()
}

/** Everything without a window. Exits when a one-off command is done; `serve` keeps running. */
export function runCli(): void {
  const flag = '--ozone-platform=headless'
  if (process.platform === 'linux' && !process.argv.includes(flag)) {
    // ponytail: Chromium picks its display platform before this code runs, so app.commandLine is too late; start once more with the flag.
    const child = spawnSync(process.execPath, [...process.argv.slice(1), flag], { stdio: 'inherit' })
    if (child.error || child.signal) process.stderr.write(`Stopped: ${child.error?.message ?? child.signal}\n`)
    process.exit(child.status ?? 1)
  }
  // No GPU on a server.
  app.disableHardwareAcceleration()
  process.umask(0o077)
  app.on('window-all-closed', () => undefined)
  run().then(
    () => command !== 'serve' && app.exit(0),
    (e) => {
      process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
      app.exit(1)
    }
  )
}
