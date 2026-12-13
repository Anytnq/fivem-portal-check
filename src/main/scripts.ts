import { existsSync } from 'fs'
import { readdir } from 'fs/promises'
import { join } from 'path'

const skipDirs = new Set(['node_modules', '.git', '.github', '.vscode', 'stream', 'dist', 'build'])
const maxDepth = 6

export async function findResources(dir: string, depth: number, out: string[]): Promise<void> {
  if (existsSync(join(dir, 'fxmanifest.lua'))) {
    out.push(dir)
    return
  }
  if (depth >= maxDepth) return

  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }

  await Promise.all(
    entries
      // <server folder>.portal-push holds the Server page's backups of old script folders.
      .filter((e) => e.isDirectory() && !skipDirs.has(e.name) && !e.name.endsWith('-nonbuild') && !e.name.endsWith('.portal-push'))
      .map((e) => findResources(join(dir, e.name), depth + 1, out))
  )
}
