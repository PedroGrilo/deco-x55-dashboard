import type { VpnAccountInput, VpnClientServerInput, VpnClientUpdate, VpnServerInput, VpnType } from "./types.ts"

// Shared by the server, the static demo and the dashboard's forms: no Node imports here.

type Body = Record<string, unknown>

/** In the order the Deco app lists them. */
export const VPN_TYPES: VpnType[] = ["wireguardvpn", "openvpn", "pptpvpn", "l2tpvpn"]

export const VPN_TEXT_MAX = 64
/** The app refuses .ovpn files over 20 KiB. */
export const OVPN_MAX_BYTES = 20480
/** Usernames on the Deco's own server: what the app's form accepts. */
export const VPN_USERNAME = /^[a-zA-Z0-9`\-~!#$%^()_'{}]+$/

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const MAC = /^([0-9A-F]{2}-){5}[0-9A-F]{2}$/
const ipToInt = (ip: string) => ip.split(".").reduce((a, o) => a * 256 + Number(o), 0)

export const isVpnType = (v: unknown): v is VpnType => typeof v === "string" && (VPN_TYPES as string[]).includes(v)

/** a.b.c.d/nn with a private-looking first octet (1–224) */
export function cidrProblem(v: string): boolean {
  const [ip, p, extra] = v.split("/")
  const prefix = Number(p)
  return extra !== undefined || !IPV4.test(ip ?? "") || !Number.isInteger(prefix) || prefix < 0 || prefix > 32 || Number(ip.split(".")[0]) < 1 || Number(ip.split(".")[0]) > 224
}

/** PPTP / L2TP client pool "a.b.c.s-a.b.c.e": same /24, ends not .0/.255, at most `max` addresses. */
export function rangeProblem(v: string, max: number): boolean {
  const [a, b, extra] = v.split("-").map((x) => x.trim())
  if (extra !== undefined || !IPV4.test(a ?? "") || !IPV4.test(b ?? "")) return true
  if (a.split(".").slice(0, 3).join(".") !== b.split(".").slice(0, 3).join(".")) return true
  const s = Number(a.split(".")[3])
  const e = Number(b.split(".")[3])
  return s === 0 || s === 255 || e === 0 || e === 255 || e < s || e - s + 1 > max || ipToInt(b) - ipToInt(a) + 1 > max
}

const text = (v: unknown, max = VPN_TEXT_MAX) => (typeof v === "string" && v.length <= max ? v : null)
const port = (v: unknown, min = 1024) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= 65535 ? v : null)
const flag = (v: unknown) => (v === undefined ? undefined : typeof v === "boolean" ? v : null)

export function parseVpnServerInput(b: Body, maxClients = 10): VpnServerInput | null {
  if (!isVpnType(b.type)) return null
  const name = text(b.name ?? "")
  if (name === null) return null
  const u: VpnServerInput = { type: b.type, name }
  if (b.type === "openvpn" || b.type === "wireguardvpn") {
    if (b.access !== "home" && b.access !== "internet") return null
    u.access = b.access
  }
  if (b.type === "openvpn") {
    const p = port(b.port)
    if ((b.protocol !== "udp" && b.protocol !== "tcp") || p === null || typeof b.subnet !== "string" || cidrProblem(b.subnet)) return null
    Object.assign(u, { protocol: b.protocol, port: p, subnet: b.subnet })
  } else if (b.type === "wireguardvpn") {
    const p = port(b.listenPort)
    const k = typeof b.keepAlive === "number" && Number.isInteger(b.keepAlive) && b.keepAlive >= 10 && b.keepAlive <= 65535 ? b.keepAlive : null
    if (p === null || k === null || typeof b.tunnelIp !== "string" || cidrProblem(b.tunnelIp) || typeof b.allowDns !== "boolean") return null
    Object.assign(u, { listenPort: p, keepAlive: k, tunnelIp: b.tunnelIp, allowDns: b.allowDns })
  } else {
    if (typeof b.clientIp !== "string" || rangeProblem(b.clientIp, maxClients)) return null
    u.clientIp = b.clientIp.replace(/\s/g, "")
    if (b.type === "pptpvpn") {
      const nb = flag(b.netbios)
      const ue = flag(b.unencrypted)
      if (nb === null || ue === null) return null
      Object.assign(u, { netbios: nb ?? false, unencrypted: ue ?? false })
    } else {
      const ipsec = flag(b.ipsec)
      if (ipsec === null) return null
      u.ipsec = ipsec ?? true
      if (b.psk !== undefined) {
        const psk = text(b.psk)
        if (!psk) return null
        u.psk = psk
      }
    }
  }
  return u
}

export function parseVpnAccountInput(b: Body, requirePassword: boolean): VpnAccountInput | null {
  const username = text(b.username)
  if (!username || !VPN_USERNAME.test(username)) return null
  if (b.password === undefined) return requirePassword ? null : { username }
  const password = text(b.password)
  return password ? { username, password } : null
}

export interface WgConf {
  privateKey: string
  address: string
  dns: string[]
  mtu?: number
  publicKey: string
  presharedKey?: string
  allowedIps: string
  endpointHost: string
  endpointPort: number
  keepAlive?: number
}

/** A wg-quick .conf, read the way the Deco app does (Interface + one Peer). */
export function parseWgConf(conf: string): WgConf | null {
  const kv = new Map<string, string>()
  for (const raw of conf.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim()
    const i = line.indexOf("=")
    if (i < 1) continue
    const k = line.slice(0, i).trim().toLowerCase()
    if (!kv.has(k)) kv.set(k, line.slice(i + 1).trim())
  }
  const key = (k: string) => {
    const v = kv.get(k)
    return v && v.length === 44 ? v : null
  }
  const privateKey = key("privatekey")
  const publicKey = key("publickey")
  const endpoint = kv.get("endpoint") ?? ""
  const m = endpoint.match(/^\[?([^\]]+?)\]?:(\d{1,5})$/)
  const address = (kv.get("address") ?? "").split(",")[0]?.trim() ?? ""
  if (!privateKey || !publicKey || !m || !address) return null
  const endpointPort = Number(m[2])
  if (endpointPort < 1 || endpointPort > 65535) return null
  const mtu = kv.has("mtu") ? Number(kv.get("mtu")) : undefined
  const keepAlive = kv.has("persistentkeepalive") ? Number(kv.get("persistentkeepalive")) : undefined
  return {
    privateKey,
    publicKey,
    address,
    dns: (kv.get("dns") ?? "").split(",").map((s) => s.trim()).filter((s) => IPV4.test(s)).slice(0, 2),
    ...(mtu && mtu >= 64 && mtu <= 1500 ? { mtu } : {}),
    ...(key("presharedkey") ? { presharedKey: key("presharedkey")! } : {}),
    allowedIps: kv.get("allowedips") || "0.0.0.0/0",
    endpointHost: m[1],
    endpointPort,
    ...(keepAlive && keepAlive >= 1 && keepAlive <= 65535 ? { keepAlive } : {}),
  }
}

export function parseVpnClientServerInput(b: Body, editing: boolean): VpnClientServerInput | null {
  if (!isVpnType(b.type)) return null
  const name = text(b.name ?? "")
  if (name === null) return null
  const u: VpnClientServerInput = { type: b.type, name }
  if (b.type === "pptpvpn" || b.type === "l2tpvpn") {
    const address = text(b.address, 253)
    const username = text(b.username)
    if (!address?.trim() || !username) return null
    Object.assign(u, { address: address.trim(), username })
    if (b.password !== undefined) {
      const pw = text(b.password)
      if (!pw) return null
      u.password = pw
    } else if (!editing) return null
    if (b.type === "pptpvpn") {
      if (b.encryption !== "auto" && b.encryption !== "max" && b.encryption !== "none") return null
      u.encryption = b.encryption
    } else if (b.psk !== undefined) {
      const psk = text(b.psk, 32)
      if (psk === null) return null
      u.psk = psk
    }
  } else if (b.type === "openvpn") {
    if (b.ovpn !== undefined) {
      if (typeof b.ovpn !== "string" || !b.ovpn.trim() || new TextEncoder().encode(b.ovpn).length > OVPN_MAX_BYTES) return null
      u.ovpn = b.ovpn
      u.filename = text(b.filename ?? "client.ovpn", 255) ?? "client.ovpn"
    } else if (!editing) return null
    if (b.username !== undefined) {
      const un = text(b.username)
      if (un === null) return null
      if (un) u.username = un
    }
    if (b.password !== undefined) {
      const pw = text(b.password)
      if (pw === null) return null
      if (pw) u.password = pw
    }
  } else {
    if (b.wgConf !== undefined) {
      if (typeof b.wgConf !== "string" || !parseWgConf(b.wgConf)) return null
      u.wgConf = b.wgConf
    } else if (!editing) return null
  }
  return u
}

export function parseVpnClientUpdate(b: Body): VpnClientUpdate | null {
  const u: VpnClientUpdate = {}
  for (const k of ["enable", "killSwitch"] as const) {
    if (b[k] === undefined) continue
    if (typeof b[k] !== "boolean") return null
    u[k] = b[k] as boolean
  }
  if (b.serverId !== undefined) {
    if (typeof b.serverId !== "string" || !b.serverId || b.serverId.length > 64) return null
    u.serverId = b.serverId
  }
  if (b.scope !== undefined) {
    if (b.scope !== "all" && b.scope !== "list") return null
    u.scope = b.scope
  }
  for (const k of ["add", "remove"] as const) {
    if (b[k] === undefined) continue
    const v = b[k]
    if (!Array.isArray(v) || v.length > 64 || v.some((m) => typeof m !== "string" || !MAC.test(m))) return null
    u[k] = v as string[]
  }
  return Object.keys(u).length ? u : null
}
