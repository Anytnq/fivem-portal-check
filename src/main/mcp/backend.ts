import { log } from '../log'
import { assetDetail, listAssets, upgradeVersion } from '../portal'
import { cancelDownload, cancelServerUpdate, downloadableAssets, downloadStatus, linkServer, serverStatus, startDownload, startServerCheck, startServerUpdate } from '../remote'
import type { McpBackend } from './tools'

export function appBackend(): McpBackend {
  return {
    serverStatus,
    checkServers: startServerCheck,
    updateServers: (targets, openCopies) => startServerUpdate(targets, openCopies, 'mcp'),
    cancelServerUpdate,
    linkServerScript: linkServer,
    listDownloadable: downloadableAssets,
    download: startDownload,
    downloadStatus,
    cancelDownload,
    findAssets: async (search) => (await listAssets(search)).map((a) => ({ id: a.id, name: a.name })),

    async asset(assetId) {
      const d = await assetDetail(assetId)
      return {
        id: d.id,
        name: d.name,
        state: d.state,
        versions: (d.versions ?? []).map((v) => ({
          id: v.id,
          version: v.version,
          state: v.state,
          releaseCandidate: v.is_release_candidate,
          createdAt: v.created_at,
          games: v.supported_games,
          canUpgrade: v.can_upgrade,
          upgradePending: v.upgrade_pending,
          errors: v.errors && Object.keys(v.errors).length ? v.errors : undefined
        }))
      }
    },

    async upgrade(assetId, versionId) {
      const versions = (await assetDetail(assetId)).versions ?? []
      const target = versionId ? versions.find((v) => v.id === versionId) : [...versions].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).find((v) => v.can_upgrade)
      if (!target) throw new Error(versionId ? `Asset ${assetId} has no version ${versionId}.` : 'No version of this asset can be upgraded for Enhanced.')
      log('mcp', `upgrade ${assetId}/${target.id} ${target.version}`)
      await upgradeVersion(assetId, target.id)
      const after = ((await assetDetail(assetId)).versions ?? []).find((v) => v.id === target.id)
      return { versionId: target.id, version: target.version, games: after?.supported_games, upgradePending: after?.upgrade_pending, state: after?.state }
    }
  }
}
