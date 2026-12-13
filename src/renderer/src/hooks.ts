import { useCallback, useEffect, useState } from 'react'
import type { AppUpdateState, DownloadProgress, ServerProgress, ServerState } from '../../shared/types'

/** The last progress of every download, by key. */
export function useDownloadProgress() {
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  useEffect(() => window.api.onDownloadProgress((p) => setProgress((s) => ({ ...s, [p.key]: p }))), [])
  return { progress, reset: useCallback(() => setProgress({}), []) }
}

/** The server scripts as the main process sees them; it sends the whole state on every change. */
export function useServers() {
  const [state, setState] = useState<ServerState | null>(null)
  useEffect(() => {
    window.api.getServers().then(setState)
    return window.api.onServerState(setState)
  }, [])
  return state
}

/** The last progress of every server script update, by path. */
export function useServerProgress() {
  const [progress, setProgress] = useState<Record<string, ServerProgress>>({})
  useEffect(() => window.api.onServerProgress((p) => setProgress((s) => ({ ...s, [p.path]: p }))), [])
  return progress
}

export function useAppUpdate() {
  const [state, setState] = useState<AppUpdateState | null>(null)

  useEffect(() => {
    window.api.getAppUpdate().then(setState)
    return window.api.onAppUpdate(setState)
  }, [])

  return state
}
