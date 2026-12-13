import type { PortalVersion } from './types'

const betaSuffix = /-(b|beta|rc)(\d*)$/i

export function splitVersion(version: string): { base: number[]; beta: number | null } {
  const m = version.trim().match(betaSuffix)
  const core = m ? version.trim().slice(0, m.index) : version.trim()
  const base = core.split('.').map((n) => parseInt(n, 10) || 0)
  while (base.length < 3) base.push(0)
  return { base, beta: m ? parseInt(m[2] || '1', 10) : null }
}

export function compareVersions(a: string, b: string): number {
  const va = splitVersion(a)
  const vb = splitVersion(b)
  for (let i = 0; i < Math.max(va.base.length, vb.base.length); i++) {
    const d = (va.base[i] ?? 0) - (vb.base[i] ?? 0)
    if (d) return d
  }
  if (va.beta === vb.beta) return 0
  if (va.beta === null) return 1
  if (vb.beta === null) return -1
  return va.beta - vb.beta
}

/** The version the portal website downloads: the newest active non-beta, else the newest active one. */
export function pickVersion(versions: PortalVersion[] | undefined): PortalVersion | null {
  const active = (versions ?? []).filter((v) => v.state === 'active').sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return active.find((v) => !v.is_release_candidate) ?? active[0] ?? null
}
