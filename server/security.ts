import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import type { BandKey, WifiUpdate } from "../shared/types.ts"

/**
 * Addresses a home router can live on: RFC1918, CGNAT (overlay/VPN ranges) and IPv6 unique-local.
 * Loopback, link-local (incl. the 169.254.169.254 metadata address) and unspecified are refused on purpose.
 */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number)
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  if (v === 6) {
    const l = ip.toLowerCase()
    if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7))
    return l.startsWith("fc") || l.startsWith("fd")
  }
  return false
}

/**
 * The login endpoint makes the server talk to whatever host the visitor types,
 * so by default only LAN addresses are accepted (prevents using it as an open proxy).
 * Names are resolved once and the connection is pinned to that address, so a DNS
 * answer cannot change between this check and the request (DNS rebinding).
 */
export async function assertRouterHost(input: string, allowPublic: boolean): Promise<string> {
  const raw = input.trim()
  if (!raw || raw.length > 255) throw new HostError()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    throw new HostError()
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || (url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) {
    throw new HostError()
  }
  if (allowPublic) return `${url.protocol}//${url.host}`

  const hostname = url.hostname.replace(/^\[|\]$/g, "")
  let address = hostname
  if (!isIP(hostname)) {
    let addrs: string[]
    try {
      addrs = (await lookup(hostname, { all: true })).map((a) => a.address)
    } catch {
      throw new HostError()
    }
    if (!addrs.length || !addrs.every(isPrivateIp)) throw new HostError("host_not_private")
    address = addrs[0]
  } else if (!isPrivateIp(hostname)) {
    throw new HostError("host_not_private")
  }
  const literal = isIP(address) === 6 ? `[${address}]` : address
  return `${url.protocol}//${literal}${url.port ? `:${url.port}` : ""}`
}

export class HostError extends Error {
  constructor(public key: "bad_host" | "host_not_private" = "bad_host") {
    super(key === "bad_host" ? "Invalid router address" : "Only private network addresses are allowed")
  }
}

/** Fixed-window limiter; enough to stop password guessing and router lock-outs. */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>()
  constructor(
    private max: number,
    private windowMs: number,
  ) {
    setInterval(() => {
      const now = Date.now()
      for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k)
    }, windowMs).unref()
  }
  /** Returns seconds to wait, or 0 when the request may proceed. */
  check(key: string): number {
    const now = Date.now()
    const h = this.hits.get(key)
    if (!h || h.reset < now) {
      this.hits.set(key, { n: 1, reset: now + this.windowMs })
      return 0
    }
    h.n++
    return h.n > this.max ? Math.ceil((h.reset - now) / 1000) : 0
  }
}

const BANDS: BandKey[] = ["band2_4", "band5_1", "band5_2", "band6"]
const MAC = /^[0-9A-F]{2}([-:][0-9A-F]{2}){5}$/i
const CONTROL = /[\u0000-\u001f\u007f]/
/** WPA2/WPA3-personal passphrase: 8–63 printable ASCII characters. */
const WPA_PASSPHRASE = /^[\x20-\x7e]{8,63}$/

export function parseWifiUpdate(body: unknown): WifiUpdate | null {
  if (!body || typeof body !== "object") return null
  const b = body as Record<string, unknown>
  if (b.network !== "host" && b.network !== "guest" && b.network !== "iot") return null
  const u: WifiUpdate = { network: b.network }
  if (b.network === "iot" && (b.bands !== undefined || b.hidden !== undefined)) return null
  if (b.network !== "iot" && b.enable5g !== undefined) return null
  if (b.enable5g !== undefined) {
    if (typeof b.enable5g !== "boolean") return null
    u.enable5g = b.enable5g
  }
  if (b.bands !== undefined) {
    if (!Array.isArray(b.bands) || !b.bands.length || !b.bands.every((x) => BANDS.includes(x as BandKey))) return null
    u.bands = b.bands as BandKey[]
  }
  if (b.enable !== undefined) {
    if (typeof b.enable !== "boolean") return null
    u.enable = b.enable
  }
  if (b.hidden !== undefined) {
    if (typeof b.hidden !== "boolean") return null
    u.hidden = b.hidden
  }
  if (b.ssid !== undefined) {
    if (typeof b.ssid !== "string" || !b.ssid.trim() || Buffer.byteLength(b.ssid) > 32 || CONTROL.test(b.ssid)) return null
    u.ssid = b.ssid
  }
  if (b.password !== undefined) {
    if (typeof b.password !== "string" || !WPA_PASSPHRASE.test(b.password)) return null
    u.password = b.password
  }
  if (u.enable === undefined && u.hidden === undefined && u.ssid === undefined && u.password === undefined && u.enable5g === undefined) return null
  return u
}

/** "aa:bb:…" or "AA-BB-…" -> "AA-BB-…" (the form the dashboard uses everywhere), or null. */
export function parseMac(v: unknown): string | null {
  return typeof v === "string" && MAC.test(v) ? v.toUpperCase().replace(/:/g, "-") : null
}

export function parseMacs(v: unknown): string[] | undefined | null {
  if (v === undefined || v === null) return undefined
  if (!Array.isArray(v) || v.length > 32 || !v.every((m) => typeof m === "string" && MAC.test(m))) return null
  return v as string[]
}

/** Raw console requests are limited to the router's own admin forms. */
export const RAW_PATH = /^admin\/[a-z0-9_]{1,40}\?form=[a-z0-9_]{1,40}$/i
/** A TMP opcode for the API console ("tmp/17008"): the app's local control channel. */
export const RAW_TMP_PATH = /^tmp\/(\d{1,5})$/

/** A LAN IPv4 address for a DHCP reservation, or null. */
export function parseLanIp(v: unknown): string | null {
  if (typeof v !== "string") return null
  const ip = v.trim()
  if (isIP(ip) !== 4 || !isPrivateIp(ip)) return null
  const last = Number(ip.split(".")[3])
  return last === 0 || last === 255 ? null : ip
}

/** Name written to the router itself: the Deco app shows up to 32 characters. */
export function parseRouterName(v: unknown): string | null {
  if (typeof v !== "string") return null
  const name = v.trim()
  return name && [...name].length <= 32 && !CONTROL.test(name) ? name : null
}
