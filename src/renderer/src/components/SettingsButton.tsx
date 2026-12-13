import { faGear, faPlus, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState, type ReactNode } from 'react'
import type { AppConfig, AppUpdateState, DiscordState, McpState } from '../../../shared/types'
import { cn, errorMessage } from '@/lib'
import { Button } from './ui/button'
import { Group, Row } from './ui/group'
import { Switch } from './ui/switch'
import { Tooltip } from './ui/tooltip'

const inputClass =
  'h-8 min-w-0 flex-1 rounded-md bg-fill px-2.5 font-mono text-footnote outline-none placeholder:font-sans placeholder:text-label-3 focus:[box-shadow:0_0_0_2px_rgba(54,255,159,0.5)]'

function Label({ children }: { children: ReactNode }) {
  return <span className="w-28 shrink-0 text-body">{children}</span>
}

function TextRow({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onSave(draft.trim())
    setDraft(null)
  }
  return (
    <Row>
      <Label>{label}</Label>
      <input
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder={placeholder}
        spellCheck={false}
        className={inputClass}
      />
    </Row>
  )
}

function SecretRow({ label, saved, placeholder, onSave }: { label: string; saved: boolean; placeholder: string; onSave: (v: string | null) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const close = () => {
    setEditing(false)
    setDraft('')
  }
  const commit = async () => {
    if (draft.trim()) await onSave(draft.trim())
    close()
  }

  if (saved && !editing) {
    return (
      <Row>
        <Label>{label}</Label>
        <span className="flex-1 font-mono text-footnote text-label-2">••••••••••••</span>
        <Button variant="plain" size="sm" onClick={() => setEditing(true)}>
          Replace
        </Button>
        <Button variant="plain" size="sm" className="hover:text-red" onClick={() => onSave(null)}>
          Remove
        </Button>
      </Row>
    )
  }
  return (
    <Row>
      <Label>{label}</Label>
      <input
        type="password"
        value={draft}
        autoFocus={editing}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            close()
          }
        }}
        placeholder={placeholder}
        spellCheck={false}
        className={inputClass}
      />
    </Row>
  )
}

/** A list of paths or patterns as chips, with an input to add one. */
function PatternRows({ items, placeholder, addLabel, onSave }: { items: string[]; placeholder: string; addLabel: string; onSave: (items: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    if (!draft.trim()) return
    onSave([...items, draft])
    setDraft('')
  }
  return (
    <>
      {items.length > 0 && (
        <Row className="flex-wrap gap-1.5">
          {items.map((item) => (
            <span key={item} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-fill pr-1 pl-2.5 font-mono text-footnote">
              {item}
              <button
                onClick={() => onSave(items.filter((d) => d !== item))}
                aria-label={`Remove ${item}`}
                className="grid size-5 cursor-pointer place-items-center rounded text-caption text-label-3 transition-colors duration-150 hover:text-red"
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </span>
          ))}
        </Row>
      )}
      <Row>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={placeholder} spellCheck={false} className={inputClass} />
        <Button variant="tinted" size="icon" icon={faPlus} aria-label={addLabel} disabled={!draft.trim()} onClick={add} />
      </Row>
    </>
  )
}

/** The Discord bot: posts server updates to a channel and takes /status, /check and /update. The token never reaches this window. */
function DiscordBot({ config, onConfig }: { config: AppConfig; onConfig: (c: AppConfig) => void }) {
  const [state, setState] = useState<DiscordState | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    window.api.discordState().then(setState, () => undefined)
    return window.api.onDiscordState(setState)
  }, [])

  const run = async (fn: () => Promise<AppConfig>) => {
    setNote(null)
    try {
      onConfig(await fn())
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }
  const test = async () => {
    setNote(null)
    try {
      setNote({ ok: true, text: await window.api.testDiscord() })
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }
  const { discord } = config
  const line = !state || state.status === 'off' ? 'Off' : state.status === 'online' ? `Online as ${state.bot}` : (state.error ?? 'Connecting')

  return (
    <Group
      header="Discord bot"
      boxClassName="bg-elevated"
      footer="Posts new versions and finished updates to the channel, and adds /status, /check and /update to its server while the app is open. /check and /update need Manage Server or the role below. Make a bot in the Discord Developer Portal and invite it with the bot and applications.commands scopes. The token is stored encrypted on this PC."
    >
      <Row>
        <span className="min-w-0 flex-1">
          <span className="block text-body">Discord bot</span>
          <span className={cn('block truncate text-caption', state?.status === 'error' ? 'text-red' : state?.status === 'online' ? 'text-accent' : 'text-label-2')}>{line}</span>
        </span>
        <Switch checked={discord.enabled} onCheckedChange={(v) => run(() => window.api.setDiscord({ enabled: v }))} label="Discord bot" />
      </Row>
      <SecretRow label="Bot token" saved={config.discordToken} placeholder="Paste the bot token" onSave={(v) => run(() => window.api.setDiscordToken(v))} />
      <TextRow label="Channel ID" value={discord.channel} placeholder="Right click the channel, Copy Channel ID" onSave={(v) => run(() => window.api.setDiscord({ channel: v }))} />
      <TextRow label="Role ID" value={discord.roleId} placeholder="Role that may run /check and /update (optional)" onSave={(v) => run(() => window.api.setDiscord({ roleId: v }))} />
      <Row>
        <Button variant="tinted" size="sm" disabled={!config.discordToken || !discord.channel} onClick={test}>
          Send test message
        </Button>
        {note && <span className={cn('min-w-0 flex-1 text-footnote break-words', note.ok ? 'text-accent' : 'text-red')}>{note.text}</span>}
      </Row>
    </Group>
  )
}

/** The MCP server AI tools (Claude Code and others) drive the app through. The token never reaches this window. */
function AiTools({ config, onConfig }: { config: AppConfig; onConfig: (c: AppConfig) => void }) {
  const [state, setState] = useState<McpState | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    window.api.mcpState().then(setState, () => undefined)
  }, [])

  const set = async (patch: { enabled?: boolean; port?: number }) => {
    setNote(null)
    try {
      setState(await window.api.setMcp(patch))
      onConfig(await window.api.getConfig())
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }
  const copy = async (rotate: boolean) => {
    try {
      await (rotate ? window.api.rotateMcpToken() : window.api.copyMcpCommand())
      setNote({ ok: true, text: rotate ? 'New token made and the command copied. Tools set up with the old token stop working; add the server again.' : 'Copied. Paste it in a terminal to add the server to Claude Code.' })
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }

  return (
    <Group
      header="AI tools (MCP)"
      boxClassName="bg-elevated"
      footer="Lets Claude Code and other MCP clients on this PC check and update your server scripts, download assets, look up portal versions and upgrade a version for GTA V Enhanced, with the same locks and rules as the pages. Only this PC can connect, and only with the token inside the copied command."
    >
      <Row>
        <span className="min-w-0 flex-1">
          <span className="block text-body">MCP server</span>
          <span className={cn('block truncate font-mono text-caption', state?.error ? 'text-red' : 'text-label-2')}>
            {state?.error ?? (state?.running ? state.url : 'Off')}
          </span>
        </span>
        <Switch checked={config.mcp.enabled} onCheckedChange={(v) => set({ enabled: v })} label="MCP server" />
      </Row>
      <TextRow label="Port" value={String(config.mcp.port)} placeholder="47823" onSave={(v) => set({ port: Number(v) })} />
      <Row>
        <Button variant="tinted" size="sm" disabled={!config.mcp.enabled} onClick={() => copy(false)}>
          Copy Claude Code command
        </Button>
        <Button variant="plain" size="sm" disabled={!config.mcp.enabled} onClick={() => copy(true)}>
          New token
        </Button>
      </Row>
      {note && (
        <Row>
          <span className={cn('min-w-0 flex-1 text-footnote break-words', note.ok ? 'text-accent' : 'text-red')}>{note.text}</span>
        </Row>
      )}
    </Group>
  )
}

function AppVersion({ state, onShowUpdate }: { state: AppUpdateState; onShowUpdate: () => void }) {
  const pending = state.status === 'available' || state.status === 'downloading' || state.status === 'ready'
  const text = state.status === 'unsupported' ? 'Updates work in the installed app.' : state.status === 'latest' ? 'This is the newest version.' : state.status === 'error' ? state.error : null

  return (
    <Group header="App" boxClassName="bg-elevated">
      <Row>
        <span className="text-body">Version</span>
        <span className="font-mono text-label-2 tabular-nums">{state.current}</span>
        <span className="ml-auto">
          {pending ? (
            <Button variant="tinted" size="sm" onClick={onShowUpdate}>
              Update to {state.version}
            </Button>
          ) : (
            <Button variant="tinted" size="sm" busy={state.status === 'checking'} disabled={state.status === 'unsupported'} onClick={() => window.api.checkAppUpdate()}>
              Check for updates
            </Button>
          )}
        </span>
      </Row>
      {text && (
        <Row>
          <span className={cn('min-w-0 flex-1 text-footnote break-words', state.status === 'error' ? 'text-red' : 'text-label-2')}>{text}</span>
        </Row>
      )}
    </Group>
  )
}

interface SettingsProps {
  config: AppConfig | null
  onConfig: (cfg: AppConfig) => void
  appUpdate: AppUpdateState | null
  onShowUpdate: () => void
  /** The button that opens Settings; a small gear when left out. */
  trigger?: ReactNode
}

export default function SettingsButton({ config, onConfig, appUpdate, onShowUpdate, trigger }: SettingsProps) {
  const [error, setError] = useState<string | null>(null)

  const run = async (fn: () => Promise<AppConfig>) => {
    setError(null)
    try {
      onConfig(await fn())
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Dialog.Root onOpenChange={() => setError(null)}>
      {trigger ? (
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      ) : (
        <Tooltip content="Settings">
          <Dialog.Trigger asChild>
            <Button variant="plain" size="icon" icon={faGear} aria-label="Settings" />
          </Dialog.Trigger>
        </Tooltip>
      )}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={(ev) => ev.preventDefault()}
          className="fixed inset-x-0 top-[6vh] z-50 mx-auto flex max-h-[88vh] w-[min(600px,calc(100vw-48px))] flex-col overflow-hidden rounded-2xl bg-group [box-shadow:0_0_0_0.5px_rgba(255,255,255,0.1),0_24px_64px_rgba(0,0,0,0.6)] focus:outline-none"
        >
          <header className="flex items-center gap-3 border-b border-separator/60 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-headline font-semibold">Settings</Dialog.Title>
              <Dialog.Description className="truncate text-footnote text-label-2">Server updates, Discord, AI tools and the app.</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="prominent">Done</Button>
            </Dialog.Close>
          </header>

          {config && (
            <div className="flex min-h-0 flex-col gap-7 overflow-y-auto px-5 pt-5 pb-6">
              {error && <p className="rounded-[10px] bg-red/15 px-4 py-2.5 text-footnote text-red">{error}</p>}

              <Group
                header="Server updates"
                boxClassName="bg-elevated"
                footer="When the Server page installs a new version, files of the old folder that match these patterns are copied over the new one, for example config.lua or data/. A carried over config may miss options the new version added. With backups off, the old folder is deleted."
              >
                <Row>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">Back up the old folder</span>
                    <span className="block text-caption text-label-2">Moved to &lt;server folder&gt;.portal-push\backups, the newest 3 of each script are kept</span>
                  </span>
                  <Switch checked={config.servers.backup} onCheckedChange={(v) => run(() => window.api.setServerSettings({ backup: v }))} label="Back up the old folder" />
                </Row>
                <PatternRows items={config.servers.keep} placeholder="Keep a file like config.lua or data/" addLabel="Add pattern" onSave={(keep) => run(() => window.api.setServerSettings({ keep }))} />
              </Group>

              <DiscordBot config={config} onConfig={onConfig} />

              <AiTools config={config} onConfig={onConfig} />

              {appUpdate && <AppVersion state={appUpdate} onShowUpdate={onShowUpdate} />}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
