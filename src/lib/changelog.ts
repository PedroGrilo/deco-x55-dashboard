import raw from "../../CHANGELOG.md?raw"

export interface Release {
  version: string
  date?: string
  changes: string[]
}

type Semver = [number, number, number]

export function parseSemver(v: string | undefined | null): Semver | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec((v ?? "").trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export function compareSemver(a: Semver, b: Semver): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

/** Releases from CHANGELOG.md, newest first. "Unreleased" and anything without a version is skipped. */
export function parseChangelog(text: string): Release[] {
  const out: Release[] = []
  let cur: Release | null = null
  for (const line of text.split(/\r?\n/)) {
    const h = /^##\s+\[?v?(\d+\.\d+\.\d+)\]?\s*(?:[-–—]\s*(\S+))?/.exec(line)
    if (h) {
      cur = { version: h[1], date: h[2], changes: [] }
      out.push(cur)
      continue
    }
    if (/^#{1,2}\s/.test(line)) {
      cur = null
      continue
    }
    if (!cur) continue
    if (/^\s*[-*]\s+/.test(line)) cur.changes.push(line.replace(/^\s*[-*]\s+/, "").trim())
    else if (line.trim() && cur.changes.length) cur.changes[cur.changes.length - 1] += " " + line.trim()
  }
  return out
}

export const RELEASES = parseChangelog(raw)

/** Releases after `from` (exclusive) up to and including `to`. */
export function releasesBetween(from: string | null, to: string): Release[] {
  const hi = parseSemver(to)
  const lo = parseSemver(from)
  if (!hi) return []
  return RELEASES.filter((r) => {
    const v = parseSemver(r.version)!
    return compareSemver(v, hi) <= 0 && (!lo || compareSemver(v, lo) > 0)
  })
}
