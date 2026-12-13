export interface PortalAsset {
  id: number
  name: string
}

/** One downloadable file of a version. game is "gta5", "rdr3", or "" for both. */
export interface PortalPack {
  id: number
  game: string
}

export interface PortalVersion {
  id: number
  version: string
  state: string
  created_at: string
  changelog: string
  is_release_candidate: boolean
  packs?: PortalPack[]
  /** Why the portal refused the version, per resource. */
  errors?: Record<string, string[]>
  /** Games it has downloads for: gta5, gta5enhanced, rdr3. */
  supported_games?: string[]
  /** The portal can try to convert it for GTA V Enhanced. */
  can_upgrade?: boolean
  upgrade_pending?: boolean
}

/** Your own assets download through "assets", the ones granted to you through "asset-grants". */
export type DownloadEntity = 'assets' | 'asset-grants'

/** An asset in the bulk download list, with the version a download would fetch. */
export interface Downloadable {
  /** `${entity}:${entityId}`, also what a download request sends back. */
  key: string
  entity: DownloadEntity
  entityId: number
  name: string
  author: string | null
  /** Granted assets list their versions without numbers; the number is known once one is downloaded. */
  version: string | null
  updatedAt: string | null
  /** When the asset was granted to you. Only granted assets have it. */
  receivedAt: string | null
  /** Changed on the portal since your last download. Only granted assets report it. */
  updated: boolean
  /** Why it can not be downloaded right now, or null. */
  unavailable: string | null
}

/** A top-level name in a downloaded zip that is already in the download folder. */
export interface DownloadConflict {
  id: string
  /** The name in the zip. */
  name: string
  /** How the entry already there is spelled. */
  existing: string
  /** The asset the zip came from. */
  asset: string
  /** The same asset unpacked that folder before, so replacing it is an update. */
  sameAsset: boolean
}

export type ConflictChoice = 'replace' | 'skip'

export interface DownloadResult {
  done: number
  failed: number
  /** Downloaded, but every folder in it was skipped. */
  skipped: number
}

export interface DownloadProgress {
  key: string
  status: 'running' | 'done' | 'skipped' | 'error'
  message?: string
  progress?: number
  /** The version being downloaded, once known. */
  version?: string
}

/** A folder of scripts sent through the portal for encryption, then unpacked into another folder. */
/** Keeping the scripts in a FiveM server folder up to date with the assets granted to you. */
export interface ServerSettings {
  /** Server folders; every folder with an fxmanifest.lua under them is a script. */
  dirs: string[]
  /** Check and install new versions on a timer while the app is open. */
  auto: boolean
  /** Minutes between automatic checks. */
  interval: number
  /** Move the old folder to backups instead of deleting it. */
  backup: boolean
  /** Files of the old folder copied over the new version, as zip-rule patterns (config.lua, data/*.json). */
  keep: string[]
  /** Scripts linked to a granted asset by hand: script path to grant id. */
  links: Record<string, number>
}

export type ServerScriptStatus = 'latest' | 'outdated' | 'unknown' | 'unmatched'

export interface ServerScript {
  path: string
  name: string
  /** The server folder it was found in. */
  server: string
  /** The folders between the server folder and the script, like [tgiann]. */
  folder: string
  /** From fxmanifest.lua. */
  version: string | null
  /** Has the .fxap file of an Asset Escrow copy. Only these are updated automatically. */
  escrowed: boolean
  grantId: number | null
  assetName: string | null
  author: string | null
  /** How the asset was found: a hand link, the app's own install, a Download page unpack, or only the name. Name matches are never updated automatically. */
  matchedBy: 'link' | 'installed' | 'download' | 'name' | null
  portalVersion: string | null
  status: ServerScriptStatus
  /** Why the status is what it is, when that is not obvious. */
  note: string | null
}

export interface GrantChoice {
  id: number
  name: string
  author: string | null
}

export interface ServerState {
  /** null until the first scan. */
  scripts: ServerScript[] | null
  /** The granted assets of the last check, to link a script by hand. */
  grants: GrantChoice[]
  checking: boolean
  updating: boolean
  /** What a running check or update is doing right now. */
  step: string | null
  checkedAt: string | null
  nextCheck: string | null
  error: string | null
}

export interface ServerProgress {
  path: string
  status: 'running' | 'done' | 'error'
  message?: string
  progress?: number
}

export interface PortalAssetDetail {
  id: number
  name: string
  state: string
  versions: PortalVersion[]
}

/** What one script update did, for the Discord post and the MCP status. */
export interface ServerUpdateResult {
  path: string
  name: string
  ok: boolean
  message: string
}

/** Who started a server update. */
export type ServerUpdateSource = 'app' | 'auto' | 'mcp' | 'discord'

/** Things the Discord bot posts about. */
export type ServerEvent = { kind: 'outdated'; scripts: ServerScript[] } | { kind: 'updated'; source: ServerUpdateSource; results: ServerUpdateResult[] }

/** A Discord bot that posts server updates to a channel and takes slash commands while the app is open. */
export interface DiscordSettings {
  enabled: boolean
  /** Channel the bot posts to; its server is where the slash commands are added. */
  channel: string
  /** Role allowed to run /check and /update, besides members who can manage the server. Empty: only those. */
  roleId: string
}

export interface DiscordState {
  status: 'off' | 'connecting' | 'online' | 'error'
  /** The bot's name once it is online. */
  bot: string | null
  error: string | null
}

/** The MCP server AI tools reach the app through, on this PC only. */
export interface McpSettings {
  enabled: boolean
  port: number
}

export interface McpState {
  running: boolean
  url: string
  error: string | null
}

/** A label the user puts on scripts (In development, Discontinued...). */
export interface AppConfig {
  /** Where bulk downloads go. */
  downloadDir: string | null
  /** Unpack bulk downloads into folders instead of keeping the zips. */
  downloadExtract: boolean
  servers: ServerSettings
  mcp: McpSettings
  discord: DiscordSettings
  /** Whether the Discord bot token is saved. The token never leaves the main process. */
  discordToken: boolean
}

export type IgnoreSource = 'default' | 'global' | 'local'

export interface IgnoreRule {
  pattern: string
  source: IgnoreSource
}

export type AuthState = 'unknown' | 'checking' | 'loggedIn' | 'loggedOut'

/** Only the open source copy, of the version in fxmanifest.lua. */
export type AppUpdateStatus = 'unsupported' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error'

export interface AppUpdateState {
  status: AppUpdateStatus
  current: string
  version: string | null
  notes: string
  percent: number
  portable: boolean
  error: string | null
}
