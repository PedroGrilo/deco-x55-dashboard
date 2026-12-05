import { createHmac, randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { serve } from "@hono/node-server"
import { getConnInfo } from "@hono/node-server/conninfo"
import { serveStatic } from "@hono/node-server/serve-static"
import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { secureHeaders } from "hono/secure-headers"
import type { SessionInfo } from "../shared/types.ts"
import { RealDecoApi, type DecoApi } from "./deco/api.ts"
import { DemoDecoApi } from "./deco/demo.ts"
import { DecoError } from "./deco/transport.ts"
import { HostError, RateLimiter, RAW_PATH, assertRouterHost, parseMacs, parseWifiUpdate } from "./security.ts"
import { Tracker } from "./tracker.ts"

const PORT = Number(process.env.PORT ?? 8080)
const DEFAULT_HOST = process.env.DECO_HOST ?? "192.168.1.254"
const ALLOW_DEMO = process.env.ALLOW_DEMO !== "false"
const ALLOW_PUBLIC_HOSTS = process.env.ALLOW_PUBLIC_HOSTS === "true"
const TRUST_PROXY = process.env.TRUST_PROXY === "true"
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true"
const SESSION_TTL = Number(process.env.SESSION_TTL_HOURS ?? 12) * 3600_000
const COOKIE = "deco_session"
const STATIC_DIR = process.env.STATIC_DIR ?? "./dist"
/** Only the configured router may be used (closes the "connect to any LAN address" surface of the login form). */
const LOCK_HOST = process.env.LOCK_HOST === "true"
/** The raw API console can send any request to the router; turn it off if you do not need it. */
const ALLOW_RAW = process.env.ALLOW_RAW !== "false"
/** Optional Host header allow-list (comma separated), e.g. "deco.lan,192.168.1.10:8080". Blocks DNS-rebinding pages. */
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
const MAX_SESSIONS = 500
/** Per-process key: router passwords are only ever kept as a keyed digest in the lookup table. */
const PROCESS_KEY = randomBytes(32)

// One API instance per router+password, shared by every browser session:
// Deco only keeps one admin session alive, so separate logins would kick each other out.
interface Entry {
  api: DecoApi
  tracker: Tracker
}
const entries = new Map<string, Entry>()
const sessions = new Map<string, { key: string; lastSeen: number }>()
const loginLimiter = new RateLimiter(8, 5 * 60_000)
const apiLimiter = new RateLimiter(600, 60_000)
/** Requests that make the router do real work or change its configuration. */
const heavyLimiter = new RateLimiter(30, 60_000)

setInterval(() => {
  const now = Date.now()
  for (const [id, s] of sessions) if (now - s.lastSeen > SESSION_TTL) sessions.delete(id)
  const used = new Set([...sessions.values()].map((s) => s.key))
  for (const [key, e] of entries) {
    if (!used.has(key)) {
      e.api.logout().catch(() => {})
      entries.delete(key)
    }
  }
}, 60_000).unref()

function current(c: Context): Entry | null {
  const id = getCookie(c, COOKIE)
  const s = id ? sessions.get(id) : undefined
  if (!s) return null
  s.lastSeen = Date.now()
  return entries.get(s.key) ?? null
}

function clientIp(c: Context): string {
  if (TRUST_PROXY) {
    // Rightmost entry: the one appended by our own proxy. Anything to its left is client-supplied.
    const fwd = c.req.header("x-forwarded-for")?.split(",").pop()?.trim()
    if (fwd) return fwd
  }
  return getConnInfo(c).remote.address ?? "unknown"
}

const fail = (c: Context, status: number, key: string, error: string, params?: Record<string, string | number>) =>
  c.json({ error, key, params }, status as 400)

const app = new Hono()

app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      fontSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
    },
    xFrameOptions: "DENY",
    referrerPolicy: "no-referrer",
    // Plain-HTTP LAN deployments are the norm; HSTS belongs on the reverse proxy.
    strictTransportSecurity: false,
  }),
)

app.onError((err, c) => {
  if (err instanceof DecoError) {
    if (err.status !== 401) console.error("[api]", err.message)
    return fail(c, err.status, err.key, err.message, err.params)
  }
  if (err instanceof HostError) return fail(c, 400, err.key, err.message)
  console.error("[api]", err)
  return fail(c, 500, "internal", "Internal error")
})

if (ALLOWED_HOSTS.length) {
  app.use(async (c, next) => {
    const host = ((TRUST_PROXY && c.req.header("x-forwarded-host")) || c.req.header("host") || "").toLowerCase()
    if (!ALLOWED_HOSTS.includes(host)) return c.text("Misdirected request", 421)
    await next()
  })
}

app.use("/api/*", async (c, next) => {
  const wait = apiLimiter.check(clientIp(c))
  if (wait) return fail(c, 429, "rate_limited", "Too many requests", { seconds: wait })
  await next()
})

app.use("/api/*", bodyLimit({ maxSize: 64 * 1024, onError: (c) => fail(c, 413, "too_large", "Request too large") }))

// CSRF: state-changing requests must be same-origin JSON (a cross-site form can do neither).
app.use("/api/*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin")
    const host = (TRUST_PROXY && c.req.header("x-forwarded-host")) || c.req.header("host")
    if (origin) {
      let originHost = ""
      try {
        originHost = new URL(origin).host
      } catch {
        /* malformed origin */
      }
      if (originHost !== host) return fail(c, 403, "forbidden", "Cross-origin request blocked")
    }
    if (!/^application\/json\b/i.test(c.req.header("content-type") ?? "")) {
      return fail(c, 415, "bad_request", "Content-Type must be application/json")
    }
  }
  c.header("Cache-Control", "no-store")
  await next()
})

const jsonBody = async (c: Context): Promise<Record<string, unknown>> => {
  const b = await c.req.json().catch(() => null)
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {}
}

app.get("/api/session", (c) => {
  const e = current(c)
  const info: SessionInfo = { authenticated: !!e, host: e?.api.host, demo: e?.api.demo, defaultHost: DEFAULT_HOST, allowDemo: ALLOW_DEMO, lockHost: LOCK_HOST, rawConsole: ALLOW_RAW }
  return c.json(info)
})

app.post("/api/login", async (c) => {
  const wait = loginLimiter.check(clientIp(c))
  if (wait) return fail(c, 429, "rate_limited", "Too many login attempts", { seconds: wait })

  const body = await jsonBody(c)
  const host = typeof body.host === "string" && body.host.trim() ? body.host : DEFAULT_HOST
  const password = typeof body.password === "string" ? body.password : ""
  let key: string
  let entry: Entry | undefined
  if (host.trim().toLowerCase() === "demo") {
    if (!ALLOW_DEMO) return fail(c, 403, "demo_disabled", "Demo mode is disabled")
    key = "demo"
    entry = entries.get(key) ?? { api: new DemoDecoApi(), tracker: new Tracker() }
  } else {
    if (!password || password.length > 128) return fail(c, 400, "password_required", "Enter the Deco password")
    const target = await assertRouterHost(LOCK_HOST ? DEFAULT_HOST : host, ALLOW_PUBLIC_HOSTS)
    key = `${target}|${createHmac("sha256", PROCESS_KEY).update(password).digest("hex")}`
    entry = entries.get(key)
    if (!entry) {
      const api = new RealDecoApi(target, password)
      await api.login()
      entry = { api, tracker: new Tracker() }
    }
  }
  entries.set(key, entry)
  if (sessions.size >= MAX_SESSIONS) {
    // Drop the least recently used session rather than growing without bound.
    const oldest = [...sessions].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0]
    if (oldest) sessions.delete(oldest[0])
  }
  const id = randomBytes(32).toString("hex")
  sessions.set(id, { key, lastSeen: Date.now() })
  const https = COOKIE_SECURE || (TRUST_PROXY && c.req.header("x-forwarded-proto") === "https")
  setCookie(c, COOKIE, id, { httpOnly: true, sameSite: "Strict", secure: https, path: "/", maxAge: SESSION_TTL / 1000 })
  return c.json({ ok: true, host: entry.api.host, demo: entry.api.demo })
})

app.post("/api/logout", (c) => {
  const id = getCookie(c, COOKIE)
  if (id) sessions.delete(id)
  deleteCookie(c, COOKIE, { path: "/" })
  return c.json({ ok: true })
})

// Everything below requires a session.
app.use("/api/*", async (c, next) => {
  if (!current(c)) return fail(c, 401, "unauthenticated", "Not signed in")
  await next()
})

app.get("/api/overview", async (c) => {
  const e = current(c)!
  return c.json(e.tracker.apply(await e.api.overview()))
})

const heavy = async (c: Context, next: () => Promise<void>) => {
  const wait = heavyLimiter.check(clientIp(c))
  if (wait) return fail(c, 429, "rate_limited", "Too many requests", { seconds: wait })
  await next()
}
for (const path of ["/api/logs", "/api/wifi", "/api/reboot", "/api/raw"]) app.use(path, heavy)

app.get("/api/logs", async (c) => c.json(await current(c)!.api.logs()))

app.post("/api/wifi", async (c) => {
  const update = parseWifiUpdate(await jsonBody(c))
  if (!update) return fail(c, 400, "bad_request", "Invalid Wi-Fi update")
  await current(c)!.api.updateWifi(update)
  return c.json({ ok: true })
})

app.post("/api/reboot", async (c) => {
  const macs = parseMacs((await jsonBody(c)).macs)
  if (macs === null) return fail(c, 400, "bad_request", "Invalid device list")
  await current(c)!.api.reboot(macs)
  return c.json({ ok: true })
})

app.post("/api/raw", async (c) => {
  if (!ALLOW_RAW) return fail(c, 403, "raw_disabled", "The API console is disabled")
  const { path, payload } = await jsonBody(c)
  if (typeof path !== "string" || !RAW_PATH.test(path)) return fail(c, 400, "bad_request", "Path must look like admin/<module>?form=<name>")
  const body = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : { operation: "read" }
  return c.json({ result: await current(c)!.api.raw(path, body) })
})

app.all("/api/*", (c) => fail(c, 404, "not_found", "Not found"))

// Static dashboard (production build) with SPA fallback.
if (existsSync(STATIC_DIR)) {
  const indexHtml = readFileSync(resolve(STATIC_DIR, "index.html"), "utf8")
  app.use("/*", serveStatic({ root: STATIC_DIR }))
  app.get("*", (c) => c.html(indexHtml))
}

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`Deco dashboard listening on http://0.0.0.0:${PORT} (default router: ${DEFAULT_HOST})`)
})
