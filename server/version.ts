import pkg from "../package.json" with { type: "json" }
import type { UpdateInfo } from "../shared/types.ts"

/** Version of this build (from package.json, bundled at build time). */
export const APP_VERSION: string = pkg.version

const REPO = "PedroGrilo/tplink-deco-dashboard"
const CHECK_EVERY = 3600_000
const RETRY_AFTER = 15 * 60_000
/** When someone has the dashboard open, look again if the last check is older than this. */
const FRESH_FOR = 10 * 60_000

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
  private enabled = false
  private lastAttempt = 0
  private inFlight: Promise<boolean> | null = null
  private etag: string | null = null
  private warned = false

  constructor(private readonly current = APP_VERSION) {}

  start() {
    this.enabled = true
    const run = async () => {
      const ok = await this.check()
      this.timer = setTimeout(run, ok ? CHECK_EVERY : RETRY_AFTER)
      this.timer.unref()
    }
    void run()
  }

  /** One request at a time; never throws. */
  check(): Promise<boolean> {
    this.inFlight ??= this.fetchTags()
      .catch((err: unknown) => {
        if (!this.warned) console.warn(`Update check failed (will retry): ${err instanceof Error ? err.message : err}`)
        this.warned = true
        return false
      })
      .finally(() => {
        this.inFlight = null
      })
    return this.inFlight
  }

  private async fetchTags(): Promise<boolean> {
    this.lastAttempt = Date.now()
    const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "tplink-deco-dashboard" }
    // A 304 does not count against GitHub's rate limit.
    if (this.etag) headers["if-none-match"] = this.etag
    const res = await fetch(`https://api.github.com/repos/${REPO}/tags?per_page=100`, { headers, signal: AbortSignal.timeout(10_000) })
    if (res.status === 304) return true
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    this.etag = res.headers.get("etag")
    this.warned = false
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

  /** The newest release when it is newer than the running one. Looks again in the background when the last check is stale. */
  info(): UpdateInfo | undefined {
    if (this.enabled && Date.now() - this.lastAttempt > FRESH_FOR) void this.check()
    const cur = parseSemver(this.current)
    const lat = this.latest && parseSemver(this.latest.version)
    if (!cur || !lat || !this.latest || !newer(lat, cur)) return undefined
    return { version: this.latest.version, url: this.latest.url }
  }
}
