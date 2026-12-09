import pkg from "../package.json" with { type: "json" }
import type { UpdateInfo } from "../shared/types.ts"

/** Version of this build (from package.json, bundled at build time). */
export const APP_VERSION: string = pkg.version

const REPO = "PedroGrilo/tplink-deco-dashboard"
const CHECK_EVERY = 6 * 3600_000
const RETRY_AFTER = 30 * 60_000

type Semver = [number, number, number]

export function parseSemver(v: string): Semver | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export function newer(a: Semver, b: Semver): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

/**
 * Asks GitHub which release tags exist (v1.2.3) and remembers the newest one, so the
 * dashboard can tell people a new version is out. Only the public tag list is fetched;
 * nothing about this install is sent. Turn it off with UPDATE_CHECK=false.
 */
export class UpdateChecker {
  private latest: { version: string; url: string } | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly current = APP_VERSION) {}

  start() {
    const run = async () => {
      const ok = await this.check().catch(() => false)
      this.timer = setTimeout(run, ok ? CHECK_EVERY : RETRY_AFTER)
      this.timer.unref()
    }
    void run()
  }

  async check(): Promise<boolean> {
    const res = await fetch(`https://api.github.com/repos/${REPO}/tags?per_page=100`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "tplink-deco-dashboard" },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return false
    const tags = (await res.json()) as { name?: unknown }[]
    let best: { tag: string; v: Semver } | null = null
    for (const t of Array.isArray(tags) ? tags : []) {
      if (typeof t?.name !== "string") continue
      const v = parseSemver(t.name)
      if (v && (!best || newer(v, best.v))) best = { tag: t.name, v }
    }
    if (best) {
      this.latest = { version: best.v.join("."), url: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(best.tag)}` }
    }
    return true
  }

  /** The newest release when it is newer than the running one. */
  info(): UpdateInfo | undefined {
    const cur = parseSemver(this.current)
    const lat = this.latest && parseSemver(this.latest.version)
    if (!cur || !lat || !this.latest || !newer(lat, cur)) return undefined
    return { version: this.latest.version, url: this.latest.url }
  }
}
