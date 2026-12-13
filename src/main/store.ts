import { app } from 'electron'
import { join } from 'path'
import type { AppConfig } from '../shared/types'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { hasSecret } from './secrets'

const file = join(app.getPath('userData'), 'config.json')

const defaults: AppConfig = {
  downloadDir: null,
  downloadExtract: false,
  servers: { dirs: [], auto: false, interval: 60, backup: true, keep: [], links: {} },
  mcp: { enabled: false, port: 47823 },
  discord: { enabled: false, channel: '', roleId: '' },
  discordToken: false
}

const saved = readJsonFile<Partial<AppConfig>>(file)
// Only the known keys: settings of removed pages are dropped on the next save.
const config: AppConfig = {
  downloadDir: saved?.downloadDir ?? defaults.downloadDir,
  downloadExtract: saved?.downloadExtract ?? defaults.downloadExtract,
  servers: { ...defaults.servers, ...saved?.servers },
  mcp: { ...defaults.mcp, ...saved?.mcp },
  discord: { ...defaults.discord, ...saved?.discord },
  discordToken: false
}

export function getConfig(): AppConfig {
  config.discordToken = hasSecret('botToken')
  return config
}

export function updateConfig(patch: (cfg: AppConfig) => void): AppConfig {
  patch(config)
  const { discordToken: _, ...stored } = config
  writeJsonFile(file, stored)
  return getConfig()
}
