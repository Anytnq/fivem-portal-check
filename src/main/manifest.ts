import { readFile } from 'fs/promises'
import { join } from 'path'

const versionLine = /^(\s*version\s*\(?\s*)(['"])([^'"]*)\2/m

export async function readManifestVersion(dir: string): Promise<string | null> {
  const content = await readFile(join(dir, 'fxmanifest.lua'), 'utf8')
  return content.match(versionLine)?.[3] ?? null
}
