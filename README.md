<p align="center">
  <img src="docs/banner.svg" alt="FiveM Portal Check" width="100%">
</p>

<p align="center">
  <a href="../../releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Anytnq/fivem-portal-check?style=flat-square&color=36ff9f&labelColor=111"></a>
  <a href="../../releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Anytnq/fivem-portal-check/total?style=flat-square&color=36ff9f&labelColor=111"></a>
  <img alt="Windows and Linux server" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20server-36ff9f?style=flat-square&labelColor=111">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-36ff9f?style=flat-square&labelColor=111">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT%20%2B%20Commons%20Clause-36ff9f?style=flat-square&labelColor=111"></a>
</p>

<p align="center">
  <b>Keep the scripts in your FiveM server up to date from the Cfx.re Portal, and download your assets in bulk.</b><br>
  Outdated scripts found and their new versions downloaded for your team to install, granted and own assets downloaded and unpacked in one go.<br>
  With a Discord bot for your team and a local MCP server for your AI assistant. On Windows, or headless on a Linux server.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#server-updates">Server updates</a> ·
  <a href="#download-assets">Download assets</a> ·
  <a href="#discord-bot">Discord bot</a> ·
  <a href="#ai-tools-mcp">AI tools (MCP)</a> ·
  <a href="#linux-server">Linux server</a> ·
  <a href="#your-data">Your data</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="docs/servers.gif" alt="Server page downloading the new versions of every outdated script at once" width="100%">
</p>

> [!NOTE]
> **This project was built with AI.** The code, the design, this README and the diagrams were written by Claude (Anthropic's AI model) inside [Claude Code](https://claude.com/claude-code), driven step by step by a human maintainer who set the requirements, tested every build against the real Cfx.re Portal and reported back what broke. Treat it like any other community tool: read the code before you trust it with your account.

> [!WARNING]
> Cfx.re does not offer a public API for the Portal. This app talks to the same endpoints the portal website uses, so a change on their side can break it at any time. It is not affiliated with or endorsed by Cfx.re, Rockstar Games or Tebex.

## Why

Keeping a FiveM server current used to mean opening the portal, checking every script you bought for a new version, downloading each zip, unpacking it over the old folder and hoping you kept your `config.lua`. FiveM Portal Check compares the scripts in your server folders with the assets granted to you, shows what is outdated and downloads the new versions, unpacked, to one folder: by hand or every hour on its own. It never touches the server. Your team looks at the new version and installs it, so nothing changes on a live server without a person deciding it.

## Features

The bar on the left has two pages: **Server** finds the outdated scripts in your server folders and downloads their new versions for your team, and **Download** gets many assets from your account at once.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/servers.gif" alt="Server page downloading the new versions of every outdated script at once"><br>
      <b>Server</b><br>
      <sub>See which scripts in your server are outdated and download their new versions, one, all, or every hour on its own. Your team installs them.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/downloads.gif" alt="Download page ticking updated assets, downloading them and asking about folders already there"><br>
      <b>Download</b><br>
      <sub>Tick any number of assets granted to you or made by you and download their newest versions in one go, unpacked if you like.</sub>
    </td>
  </tr>
</table>

- **Discord bot.** Posts new versions and finished downloads to a channel and takes `/status`, `/check` and `/download` from your team. See [Discord bot](#discord-bot).
- **AI tools (MCP).** A local MCP server lets Claude Code and other AI tools check your server scripts, download their new versions, download assets and look up portal versions. See [AI tools (MCP)](#ai-tools-mcp).
- **Linux server.** A headless build runs as a systemd service on the server itself, with the login data encrypted. See [Linux server](#linux-server).
- **No automatic installs.** Nothing on your server is changed by the app, and the app does not update itself either: you install new versions of scripts and of the app by hand.
- **Log in with the browser you already use.** No passwords and no copied cookies. See [Logging in](#logging-in).
- **Clear errors.** Every step shows its own status, and everything goes to a log file you can open from the app.

## Install

1. Download the latest **`FiveM-Portal-Check-Setup-x.y.z.exe`** (installer) or **`FiveM-Portal-Check-x.y.z-portable.exe`** from [Releases](../../releases).
2. Download **`FiveM-Portal-Check-Connector-x.y.z.zip`** from the same release and extract it.
3. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and pick the extracted folder. The installed app also ships the extension; `...` → **Open browser extension folder** shows where.
4. Start the app, click **Log in with browser**, then add your server folder and pick a download folder outside it on the **Server** page.

The app does not update itself. For a new version, download it from [Releases](../../releases) and install it over the old one; **Settings → App** shows the installed version and links there.

For a Linux server without a screen, see [Linux server](#linux-server).

The app opens the login page in your **default** browser, so install the extension there. Chromium browsers (Chrome, Edge, Brave, Opera) are supported.

### Coming from FiveM Portal Push

FiveM Portal Check 2.0 is the same app without the Push and Escrow pages, under a new name. An installed FiveM Portal Push does not update to it by itself, since it looks for releases in the old repository, and Windows installs FiveM Portal Check next to it instead of over it:

1. Install FiveM Portal Check from [Releases](../../releases). Your server folders, download folder, MCP token and portal login are taken over, as both apps use the same data folder.
2. Uninstall FiveM Portal Push in Windows Settings, Apps.
3. The installed browser extension keeps working; load the new Connector zip when you like to see the new name.
4. If you added the MCP server to Claude Code before, add it again with **Copy Claude Code command**: it is now called `portal-check`, and the push tools are gone.

### Coming from 2.x

From 3.0 the app no longer replaces anything in your server and no longer updates itself:

1. Install 3.0 by hand from [Releases](../../releases); 2.x does not find it on its own.
2. Pick a download folder outside your server folders on the **Server** page. New versions go to `<download folder>/server-updates`, and your team installs them.
3. The `<server folder>.portal-push` backup folders of 2.x are no longer used; delete them once you do not need the old copies.
4. On a [Linux server](#linux-server), add `downloadDir` to `config.json` and give the service user write access to it; `backup` and `keep` there are ignored now.
5. In Discord, `/download` takes the place of `/update`. In MCP clients, `download_server_updates` and `cancel_server_download` take the place of `update_server_scripts` and `cancel_server_update`.

## Server updates

<p align="center">
  <img src="docs/screenshot-servers.png" alt="Server page with outdated scripts, a download folder and automatic downloads on" width="100%">
</p>

The **Server** page finds the scripts in your server that are behind the portal and downloads their new versions. It never installs them: the app only reads the server folders, and your team copies the new version in after a look. Add the folder that holds your resources (for example `server-data/resources`); every folder with an `fxmanifest.lua` under it shows up, `[category]` folders included.

- **Download folder.** Set it on the Server page or the Download page; both use the same one. New versions of server scripts go to `<download folder>/server-updates/<asset>/<version>`, unpacked, with every resource of the asset's zip in it. The download folder must lie outside your server folders, so nothing the app writes can end up in the server.
- **Matching.** A script is matched to an asset granted to you: first a link you picked by hand, then an install the app saw before, then the asset the Download page of an older version unpacked there, then the same name (case, spaces and dashes ignored). Your own assets are in the granted list too. Anything else shows under **Not matched**, where **Link** picks the asset by hand. A match by name could be another seller's script with the same name, so check the asset shown under the script name.
- **Versions.** The installed version comes from `fxmanifest.lua`, the portal version is the one the portal website would give you. A version that can not be compared shows as **Unknown** and can still be downloaded. When your team installs a download, the app sees the new `fxmanifest.lua` on the next check and from then on knows which portal version is installed, even if the numbers do not compare.
- **Few portal requests.** A check reads the granted list once, and the versions only of matched assets that changed since the last check, one after another. The Cfx.re firewall blocks apps that ask too much, so nothing else is read.
- **Downloading.** **Download** on a row, or **Download all**, fetches the newest version. The row then shows **Downloaded**; click it to open the folder. It stays that way until the new version is in the server. Other scripts of the same asset share the download. Open copies (no `.fxap` file, for example your own script under development) are marked, since the portal gives the encrypted build.
- **Automatic downloads.** With **Download automatically** on, the app checks every 15 minutes to 6 hours while it is open and downloads every new version of a matched script. A version is downloaded once; a check waits while a download from the Download page is going.

## Download assets

<p align="center">
  <img src="docs/screenshot-downloads.png" alt="Download assets page with granted assets, some of them unpacked" width="100%">
</p>

The **Download** page in the left bar has two lists: **Granted to me** (assets you bought or were given) and **Created by me** (your own uploads). Pick the folder they go to once, tick the assets and press **Download**.

- Each row shows the version a download fetches, when the asset was last updated and, for granted assets, when you received it. Sort by last updated, date received or name. The portal leaves version numbers out of the granted list, so a granted asset shows its version once it is downloaded.
- Each asset downloads its newest active version, the same one the portal website gives you: the newest non-beta, or the newest beta when there is nothing else. Assets that are disabled or have no active version can not be ticked.
- Granted assets that changed since your last download carry an **Updated** tag, and **Select updated** ticks all of them.
- Downloads run one after another. Each one is saved as `<asset name>-<version>.zip`. A file that is already there is never overwritten: the new zip gets a ` (2)` suffix, as does the second of two assets with the same name in one batch. A cancelled or failed download leaves no half file behind.
- With **Unzip into folders** on, every zip is unpacked into the download folder under the folder names inside it, and then deleted. Folders with free names go in at once. When a name is already taken, nothing there is touched until the batch ends: one list then shows every taken name, and you pick **Skip** or **Replace** for each, or **Skip all** / **Replace all**. A folder the same asset unpacked before starts on Replace, anything else on Skip, and closing the list skips them all. Replace moves the old folder aside, puts the new one in and then deletes the old one; if the old folder is in use by another program, it stays and that asset shows an error. The download folder must lie outside your server folders, so this never touches the server. An asset whose folders were all skipped is marked as skipped. The app remembers which asset unpacked what in a `.portal-push-unzipped.json` file in that folder. Zips that would unpack to more than 8 GB or 200,000 files are refused.

## Discord bot

The bot posts to one channel of your Discord server while the app is open:

- **Updates available:** after a check, the scripts that became outdated since the last post.
- **Downloaded:** after every download run, from the app, the automatic run, an AI tool or Discord, each script with its old and new version and the folder, or the error. A reminder that nothing on the server was changed.

<p align="center">
  <img src="docs/screenshot-settings.png" alt="Settings, Discord bot: switch, bot token, channel ID, role ID and Send test message" width="80%">
</p>

It also adds three slash commands to that server:

| Command | Who | What it does |
| --- | --- | --- |
| `/status` | everyone | The outdated scripts, which of them are downloaded and waiting to be installed, and when the last check ran. |
| `/check` | Manage Server, or the role set in Settings | Checks the portal now and answers with the result. |
| `/download [script]` | Manage Server, or the role set in Settings | Downloads the new version of the script (with autocomplete), or of every outdated one, to the download folder. Nothing is installed. |

**Set it up**

1. In the [Discord Developer Portal](https://discord.com/developers/applications), make an application, open **Bot** and copy its token.
2. Invite it with **OAuth2 → URL Generator**, scopes `bot` and `applications.commands`, permissions **Send Messages** and **Embed Links**.
3. In the app, open **Settings → Discord bot**, paste the token, the channel ID and, if you like, the ID of the role that may run `/check` and `/download` (Developer Mode in Discord, right click, Copy ID), and switch it on. **Send test message** checks the channel.

The token is stored encrypted with Windows DPAPI (on a [Linux server](#linux-server), with the service key) and never shown in the window. The bot needs no privileged intents and reads no messages; it only gets the commands sent to it.

## AI tools (MCP)

<p align="center">
  <img src="docs/screenshot-mcp.png" alt="Settings, AI tools (MCP): the server switch, its port and the Copy Claude Code command button" width="80%">
</p>

Ask your AI assistant to look after the server: *"check the server scripts and download everything that is outdated except mdt"*, or *"download every granted asset that changed"*. The app runs a [Model Context Protocol](https://modelcontextprotocol.io) server that Claude Code and other MCP clients with Streamable HTTP support can use while the app is open.

**Set it up**

1. Open **Settings**, **AI tools (MCP)** and switch on **MCP server**. It listens on `http://127.0.0.1:47823/mcp`; change the port there if another program uses it.
2. Press **Copy Claude Code command** and paste it in a terminal. It looks like this, with your own token:
   ```
   claude mcp add --transport http --scope user portal-check http://127.0.0.1:47823/mcp --header "Authorization: Bearer <token>"
   ```
3. Other clients take the same URL and header. In a project's `.mcp.json`, for example:
   ```json
   {
     "mcpServers": {
       "portal-check": {
         "type": "http",
         "url": "http://127.0.0.1:47823/mcp",
         "headers": { "Authorization": "Bearer <token>" }
       }
     }
   }
   ```

**Tools**

| Tool | What it does |
| --- | --- |
| `server_status` | The scripts in your server folders: installed and portal version, status (`downloaded` = waiting in the download folder), matched asset, open copies, whether a check or download runs, and the results of the last download. |
| `check_server_scripts` | Starts a check, as **Check now** does. |
| `download_server_updates` | Downloads the new versions of the named scripts, or of every outdated one, to `<download folder>/server-updates`. Nothing is installed. |
| `cancel_server_download` | Stops a running download of server updates. |
| `link_server_script` | Links a script to a granted asset by hand, or back to automatic matching. |
| `list_downloadable_assets` | The granted or own assets on the Download page, with the version a download fetches. |
| `download_assets` | Starts a download into the folder set on the Download page; taken folder names are all skipped or all replaced. |
| `download_status` | Each asset of that download with its status, and the result. |
| `cancel_download` | Stops the running download after the current file. |
| `find_portal_assets` | Your portal assets whose name contains a text. |
| `portal_asset` | One asset with its versions: state, beta, the games it has downloads for (`gta5`, `gta5enhanced`), whether it can be upgraded for Enhanced, and why the portal refused a version. |
| `upgrade_for_enhanced` | Asks the portal to convert a version for FiveM on GTA V Enhanced, as the portal's Upgrade button does. |

**Security**

- The server is off until you switch it on, and listens on `127.0.0.1` only: other PCs can not reach it.
- Every request needs the token from the copied command. It is made on this PC, stored encrypted with Windows DPAPI (on a [Linux server](#linux-server), with the service key) next to your other secrets, and never shown in the window. **New token** makes another one and the old one stops working.
- Requests from a web page are refused (any request with an `Origin` header, and any host name other than `127.0.0.1` or `localhost`), so a site you open can not drive the app.
- Checks and downloads share their locks with the window: one at a time, and an automatic run waits for them. A tool only picks scripts from the last scan of your server folders.
- No tool changes your server folders. Your AI client asks before it runs a tool, unless you allowed it to run them freely.

## Linux server

The Linux build runs on the server itself, without a screen: a systemd service checks for new script versions and downloads them, runs the Discord bot and the MCP server, and downloads assets when the bot or an AI tool asks. There is no window; you log in with a link from the command line and edit the settings in a file.

**Login data is encrypted.** On a server there is no keychain, so the app keeps the portal session in memory and saves it to `session.enc`, and the bot and MCP tokens to `secrets.json`, all encrypted with AES-256-GCM. The key is a file only root can read. systemd hands it to the service as a [credential](https://systemd.io/CREDENTIALS/), so the service user can not read it outside the service. A key file that other users can read is refused.

**Install** (Debian or Ubuntu, as root):

```sh
apt install ./FiveM-Portal-Check-x.y.z-amd64.deb   # from Releases; pulls in the libraries Chromium needs
useradd --system --create-home --home-dir /var/lib/fivem-portal-check --shell /usr/sbin/nologin fivem-portal-check
install -d -m 700 /etc/fivem-portal-check
(umask 077; openssl rand -base64 48 > /etc/fivem-portal-check/key)
```

Give `fivem-portal-check` read access to your resources folder, and write access to the download folder, which must lie outside it (for example `/srv/fivem/downloads`). The service never writes to the server.

`/etc/systemd/system/fivem-portal-check.service`:

```ini
[Unit]
Description=FiveM Portal Check
After=network-online.target
Wants=network-online.target

[Service]
User=fivem-portal-check
ExecStart=/usr/bin/fivem-portal-check serve
LoadCredential=portal-check-key:/etc/fivem-portal-check/key
UMask=0077
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
```

Leave out `NoNewPrivileges=`: Chromium's sandbox needs it off.

**Commands** run as the service user with the same key. This shell function does that (put it in root's `~/.bashrc`):

```sh
fpc() { systemd-run --quiet --pty --wait --collect --uid=fivem-portal-check \
  -p LoadCredential=portal-check-key:/etc/fivem-portal-check/key /usr/bin/fivem-portal-check "$@"; }
```

| Command | What it does |
| --- | --- |
| `fpc login` | Prints a forum link. Open it in the browser on your own PC and log in; the browser then lands on `portal.cfx.re/authenticate?...`, which may show an error. Paste that whole address back; the server finishes the login. |
| `fpc logout` | Forgets the portal session. |
| `fpc discord-token` | Saves the bot token you paste; empty removes it. |
| `fpc mcp-token` | Prints the MCP token and URL; `--rotate` makes a new one. Works while the service runs. |
| `fpc help` | Lists the commands. |

Every command but `mcp-token` needs the service stopped, so two processes never write the session at once:

```sh
systemctl stop fivem-portal-check
fpc login
fpc discord-token
systemctl enable --now fivem-portal-check
journalctl -u fivem-portal-check -f     # the log, also in ~/.config/fivem-portal-push/logs
```

**Settings** are in `/var/lib/fivem-portal-check/.config/fivem-portal-push/config.json`; restart the service after you change them. Only the keys you set are needed:

```json
{
  "servers": { "dirs": ["/srv/fivem/server-data/resources"], "auto": true, "interval": 60 },
  "downloadDir": "/srv/fivem/downloads",
  "downloadExtract": true,
  "discord": { "enabled": true, "channel": "813192868906532905", "roleId": "" },
  "mcp": { "enabled": true, "port": 47823 }
}
```

The MCP server listens on `127.0.0.1` of the server only. Reach it from your PC through SSH, then add it to Claude Code with the token from `fpc mcp-token`:

```sh
ssh -N -L 47823:127.0.0.1:47823 you@your-server
claude mcp add --transport http --scope user portal-check http://127.0.0.1:47823/mcp --header "Authorization: Bearer <token>"
```

New versions land in `/srv/fivem/downloads/server-updates/<asset>/<version>`; your team installs them. The Linux build does not update itself either: install the new `.deb` and restart the service.

## Logging in

<p align="center">
  <img src="docs/login.svg" alt="Browser login sequence" width="100%">
</p>

The portal signs you in through the Cfx.re forum. Google and Discord sign-in do not work inside embedded app windows, so the app borrows your normal browser for the one step that needs it:

1. The app asks the portal for a login link inside its own session.
2. A small browser extension opens that link in your browser, where you are already logged in on the forum.
3. The forum sends a one-time code back to the portal. The extension catches it, closes the tab and hands the code to the app.
4. The app finishes the login itself and keeps its own portal session.

Your browser's cookies are never read or copied, and your browser stays logged in. A fallback "Log in inside the app" window is in the `...` menu.

On a [Linux server](#linux-server) there is no extension: `login` prints the link from step 1, you open it in your browser and paste back the address with the code from step 3. The server does step 4.

## Your data

| What | Where |
| --- | --- |
| Settings: server folders and the automatic download, the download folder, Discord channel and role, MCP server switch and port | `%APPDATA%/fivem-portal-push/config.json` |
| MCP token and Discord bot token, encrypted with Windows DPAPI | `%APPDATA%/fivem-portal-push/secrets.json` |
| Granted assets and their versions from the last server check, what was downloaded for which script and which installs the app has seen | `%APPDATA%/fivem-portal-push/server-updates.json` |
| New versions of server scripts, downloads in progress | `<download folder>/server-updates` |
| Log file | `%APPDATA%/fivem-portal-push/logs/portal-push.log` |
| Portal session | the app's own browser profile in the same folder |

On a [Linux server](#linux-server) the same files are in `~/.config/fivem-portal-push` of the service user (`/var/lib/fivem-portal-check/.config/fivem-portal-push`). There the portal session is `session.enc` and the tokens in `secrets.json` are encrypted with AES-256-GCM and the service key, not DPAPI.

Nothing is sent anywhere except to `portal-api.cfx.re`, `portal.cfx.re`, `forum.cfx.re` and, only when you switch the bot on, `discord.com` and `gateway.discord.gg`. The app does not look for updates of itself. During a browser login on Windows the app listens on `127.0.0.1:47821` for a few minutes so the extension can hand over the code; with the MCP server switched on it also listens on `127.0.0.1:47823`. The log contains request paths and status codes, never cookie values or tokens.

## Development

```bash
npm install
npm run dev          # start the app with hot reload for the UI
npm run typecheck
npm test             # unit tests (vitest): MCP tools, the HTTP guard, the Discord posts, the headless encryption and the download folder check
npm run build        # compile main, preload and renderer into out/
npm run dist         # build the installer and portable exe into dist/
npm run icons        # regenerate icons from build/icon.svg
npm run demo         # open the app with a made-up server and a fake portal
npm run screenshots  # capture docs/screenshot-*.png and the GIF frames from the demo
npm run gifs         # turn the frames into docs/*.gif (needs ffmpeg, or FFMPEG=<path>)
```

Changes in `src/main` or `src/preload` need a restart of `npm run dev`.

The headless commands run from the build too, with a key file and the demo data folder so your own settings stay untouched:

```bash
head -c 48 /dev/urandom > /tmp/key && chmod 600 /tmp/key
npm run build
PORTAL_CHECK_KEY_FILE=/tmp/key npx electron . help --demo
PORTAL_CHECK_KEY_FILE=/tmp/key npx electron . serve --demo
```

On Windows, Electron can not read the terminal, so `login` and `discord-token` only work on Linux. The `linux-headless` CI job installs the `.deb` on Ubuntu without a display and runs the commands and the MCP server.

```
src/
  main/        Electron main process: portal API, login, downloads, server checks and update downloads, Discord bot,
               the headless commands for Linux (cli.ts) and their encryption (headless.ts)
    mcp/       the MCP server: tools, the app backend behind them, the local HTTP endpoint
  preload/     the window.api bridge
  renderer/    React UI (Tailwind v4, Radix, motion)
  shared/      types and version helpers used by both sides
test/          vitest unit tests
extension/     the browser connector (Manifest V3)
build/         app icon sources
docs/          README images
```

Portal endpoints used (`https://portal-api.cfx.re/v1/`): `auth/discourse`, `me/assets`, `me/asset-grants`, `assets/{id}`, `assets/{id}/versions/{vid}/upgrade`, and `assets/{id}/versions/{vid}/packs/{pid}/download` / `asset-grants/{gid}/versions/{vid}/packs/{pid}/download`, which answer with a short-lived link to the zip.

Stack: Electron, electron-vite, React 19, TypeScript, Tailwind CSS v4, Radix UI, Font Awesome, yauzl, the MCP TypeScript SDK, zod, vitest.

## Releasing

The version number and the release notes come from the commit messages, through [release-please](https://github.com/googleapis/release-please):

1. Write commits as [Conventional Commits](https://www.conventionalcommits.org/). `feat:` raises the minor version, `fix:` and `perf:` the patch version, and `feat!:` the major version. Only these three types appear in the notes.
2. Every push to `main` runs the type check, the tests and the Linux check, and opens or updates a release pull request with the next version, `CHANGELOG.md` and `package.json`. Nothing is released yet.
3. Merging that pull request tags the version and publishes the release. The [Release workflow](.github/workflows/release.yml) then type-checks, tests, builds on Windows and Linux and attaches the installer, the portable exe, the extension zip and the `.deb`.

Once per repository (a fork included), allow the workflow to open that pull request: **Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests**.

To force a version, add a `Release-As: 2.1.0` line at the end of a commit message. A beta is still made by hand: publish a release with a tag like `v2.1.0-beta.1`. To rebuild an existing release, run the workflow by hand from the Actions tab and enter its tag.

## License

[MIT with the Commons Clause](LICENSE). You can use FiveM Portal Check for anything, and you can change it and share your changes. You can not sell it, or a version of it, or charge for a service that is mostly this app. Keep the license notice in copies and forks.

## Credits

- The portal endpoints were first mapped by [Tynopia/cfx-portal-upload](https://github.com/Tynopia/cfx-portal-upload) (MIT).
- Started as a fork of [TGIANN/fivem-portal-push](https://github.com/TGIANN/fivem-portal-push) by TGIANN, the licensor in [LICENSE](LICENSE). Versions up to 1.11.0 in the [changelog](CHANGELOG.md) are from that repository; the data folder still carries its name, so an existing install keeps its settings.
- Built with [Claude Code](https://claude.com/claude-code).
