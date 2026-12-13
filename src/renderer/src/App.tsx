import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppConfig, AuthState } from '../../shared/types'
import AccountButton, { type LoginMethod } from './components/AccountButton'
import AppUpdateDialog from './components/AppUpdateDialog'
import DownloadsPage from './components/DownloadsPage'
import ServersPage from './components/ServersPage'
import NavRail, { type Page } from './components/NavRail'
import { TooltipProvider } from './components/ui/tooltip'
import { useAppUpdate } from './hooks'
import { errorMessage, isAuthError } from './lib'

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [page, setPage] = useState<Page>('servers')
  const [visited, setVisited] = useState<Partial<Record<Page, boolean>>>({ servers: true })
  const [auth, setAuth] = useState<AuthState>('checking')
  const [authError, setAuthError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState<LoginMethod | null>(null)
  const appUpdate = useAppUpdate()
  const [updateOpen, setUpdateOpen] = useState(false)
  const announced = useRef<string | null>(null)

  // Each new version opens the update screen once; after "Later" it waits in the nav rail.
  useEffect(() => {
    if (appUpdate?.status !== 'available' || appUpdate.version === announced.current) return
    announced.current = appUpdate.version
    setUpdateOpen(true)
  }, [appUpdate])

  const onAuthError = useCallback((e: unknown) => {
    if (isAuthError(e)) setAuth('loggedOut')
  }, [])

  useEffect(() => {
    window.api.getConfig().then(setConfig)
    window.api
      .checkAuth()
      .then((r) => setAuth(r.ok ? 'loggedIn' : 'loggedOut'))
      .catch((e) => {
        setAuth('loggedOut')
        setAuthError(errorMessage(e))
      })
  }, [])

  const login = async (method: LoginMethod) => {
    setWaiting(method)
    setAuthError(null)
    try {
      const done = method === 'browser' ? await window.api.browserLogin() : await window.api.login()
      const check = done ? await window.api.checkAuth() : null
      setAuth(check?.ok ? 'loggedIn' : 'loggedOut')
      if (!check) setAuthError('The login was not finished. Try again.')
      else if (!check.ok) setAuthError(check.reason ?? 'The portal did not accept the session.')
    } catch (e) {
      setAuth('loggedOut')
      setAuthError(errorMessage(e))
    } finally {
      setWaiting(null)
    }
  }

  const logout = async () => {
    await window.api.logout()
    setAuth('loggedOut')
  }

  const account = (
    <AccountButton auth={auth} waiting={waiting} error={authError} onLogin={login} onCancel={() => window.api.cancelBrowserLogin()} onLogout={logout} />
  )
  const openPage = (p: Page) => {
    setPage(p)
    setVisited((v) => ({ ...v, [p]: true }))
  }

  return (
    <TooltipProvider>
      <div className="flex h-full">
        <NavRail page={page} onPage={openPage} config={config} onConfig={setConfig} appUpdate={appUpdate} onShowUpdate={() => setUpdateOpen(true)} />
        {appUpdate?.version && <AppUpdateDialog state={appUpdate} open={updateOpen} onOpenChange={setUpdateOpen} />}
        {/* Every page stays mounted once opened, so a long run keeps its progress while you look at another page. */}
        {config &&
          (['servers', 'downloads'] as const).map(
            (p) =>
              visited[p] && (
                <main key={p} className={page === p ? 'flex min-w-0 flex-1 flex-col' : 'hidden'}>
                  {p === 'downloads' ? (
                    <DownloadsPage config={config} auth={auth} account={account} waiting={waiting === 'browser'} onLogin={() => login('browser')} onAuthError={onAuthError} onConfig={setConfig} />
                  ) : (
                    <ServersPage config={config} auth={auth} account={account} waiting={waiting === 'browser'} onLogin={() => login('browser')} onAuthError={onAuthError} onConfig={setConfig} />
                  )}
                </main>
              )
          )}
      </div>
    </TooltipProvider>
  )
}
