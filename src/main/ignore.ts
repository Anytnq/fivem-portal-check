import picomatch from 'picomatch'
import type { IgnoreRule } from '../shared/types'

// Windows and macOS file names ignore case, so "Server.CFG" must match server.cfg.
const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin'

export type IgnoreMatcher = (relPath: string, isDir: boolean) => IgnoreRule | null

export function compileRules(rules: IgnoreRule[]): IgnoreMatcher {
  const compiled = rules.map((rule) => {
    let p = rule.pattern.replace(/\\/g, '/').replace(/^\//, '')
    const dirOnly = p.endsWith('/')
    if (dirOnly) p = p.slice(0, -1)
    const isMatch = picomatch(p, { dot: true, basename: !p.includes('/'), nocase: caseInsensitive })
    return { rule, dirOnly, isMatch }
  })

  return (relPath, isDir) => {
    for (const c of compiled) {
      if (c.dirOnly && !isDir) continue
      if (c.isMatch(relPath)) return c.rule
    }
    return null
  }
}

export function isExcluded(match: IgnoreMatcher, relPath: string): boolean {
  const isDir = relPath.endsWith('/')
  const parts = relPath.replace(/\/$/, '').split('/')
  for (let i = 1; i < parts.length; i++) if (match(parts.slice(0, i).join('/'), true)) return true
  return match(parts.join('/'), isDir) !== null
}
