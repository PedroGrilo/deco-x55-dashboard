import type {
  DdnsProvider,
  DdnsUpdate,
  DhcpUpdate,
  Ipv6AddrType,
  Ipv6DialType,
  Ipv6LanAssign,
  Ipv6Update,
  LanUpdate,
  VlanUpdate,
  WanDialType,
  WanUpdate,
} from "./types.ts"

// No Node imports: used by the server, the static demo and the dashboard's forms.
// The rules follow the ones the Deco app checks before it sends a change.

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const CONTROL = /[\u0000-\u001f\u007f]/

export const isIpv4 = (v: unknown): v is string => typeof v === "string" && IPV4.test(v)
export const ipToInt = (ip: string) => ip.split(".").reduce((a, o) => ((a << 8) | Number(o)) >>> 0, 0)
export const intToIp = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".")

export function isIpv6(v: unknown): v is string {
  if (typeof v !== "string" || !v.includes(":") || v.length > 45 || /[^0-9a-fA-F:.]/.test(v)) return false
  try {
    new URL(`http://[${v}]/`)
    return true
  } catch {
    return false
  }
}

/** Not 0.x, loopback or multicast/reserved: something a device can actually talk to. */
export function isUnicastIpv4(v: unknown): v is string {
  if (!isIpv4(v)) return false
  const a = Number(v.split(".")[0])
  return a !== 0 && a !== 127 && a < 224
}

/** Prefix length of a contiguous mask, or null. */
export function maskBits(mask: unknown): number | null {
  if (!isIpv4(mask)) return null
  const inv = ~ipToInt(mask) >>> 0
  if (((inv + 1) & inv) !== 0 && inv !== 0xffffffff) return null
  return 32 - Math.round(Math.log2(inv + 1))
}

export function subnetOf(ip: string, mask: string) {
  const m = ipToInt(mask)
  const network = (ipToInt(ip) & m) >>> 0
  return { network, broadcast: (network | (~m >>> 0)) >>> 0 }
}

export function inSubnet(ip: string, net: string, mask: string) {
  if (!isIpv4(ip) || !isIpv4(net) || !isIpv4(mask)) return false
  return subnetOf(ip, mask).network === subnetOf(net, mask).network
}

/** First and last usable address of the subnet, for hints in the forms. */
export function hostRange(ip: string, mask: string): [string, string] | null {
  if (!isIpv4(ip) || maskBits(mask) === null) return null
  const { network, broadcast } = subnetOf(ip, mask)
  return [intToIp(network + 1), intToIp(broadcast - 1)]
}

const PRIVATE_BLOCKS: [number, number][] = [
  [ipToInt("10.0.0.0"), ipToInt("10.255.255.255")],
  [ipToInt("172.16.0.0"), ipToInt("172.31.255.255")],
  [ipToInt("192.168.0.0"), ipToInt("192.168.255.255")],
]

/** Masks the Deco app offers; any other contiguous mask that leaves at least 20 addresses also works. */
export const LAN_MASKS = ["255.255.255.0", "255.255.252.0", "255.255.0.0", "255.0.0.0"]

const usable = (v: string) => v && v !== "0.0.0.0"

/**
 * Problems with a new LAN address, as an error key the dashboard translates (err.<key>), or null.
 * `wanIp` and `dnsServers` come from the router: the new subnet must not contain them.
 */
export function lanProblem(u: LanUpdate, ctx: { ip?: string; wanIp?: string; dnsServers?: string[] }): string | null {
  if (!isIpv4(u.ip)) return "lan_bad_ip"
  const bits = maskBits(u.mask)
  // At least 20 addresses, as the Deco app asks.
  if (bits === null || bits < 8 || bits > 27) return "lan_bad_mask"
  const { network, broadcast } = subnetOf(u.ip, u.mask)
  const ip = ipToInt(u.ip)
  if (ip === network || ip === broadcast) return "lan_bad_ip"
  // The whole subnet has to be a private range.
  if (!PRIVATE_BLOCKS.some(([a, b]) => network >= a && broadcast <= b)) return "lan_not_private"
  if (ctx.wanIp && usable(ctx.wanIp) && inSubnet(ctx.wanIp, u.ip, u.mask)) return "lan_wan_conflict"
  for (const d of ctx.dnsServers ?? []) {
    if (usable(d) && d !== ctx.ip && inSubnet(d, u.ip, u.mask)) return "lan_dns_conflict"
  }
  return null
}

/** Problems with a DHCP pool for the given LAN, or null. */
export function dhcpProblem(u: DhcpUpdate, lan: { ip: string; mask: string }): string | null {
  if (!isIpv4(u.start) || !isIpv4(u.end)) return "dhcp_bad_ip"
  const range = hostRange(lan.ip, lan.mask)
  if (!range) return null
  const [first, last] = range.map(ipToInt)
  const start = ipToInt(u.start)
  const end = ipToInt(u.end)
  if (start < first || start > last || end < first || end > last) return "dhcp_out_of_subnet"
  if (start > end) return "dhcp_range"
  const router = ipToInt(lan.ip)
  if (router >= start && router <= end) return "dhcp_router_in_pool"
  for (const d of [u.dns1, u.dns2]) if (d && !isUnicastIpv4(d)) return "dhcp_bad_dns"
  if (!u.dns1 && u.dns2) return "dhcp_bad_dns"
  return null
}

// ---- Request bodies (server and static demo) ----------------------------------

type Body = Record<string, unknown>

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null
  return v.length >= 1 && [...v].length <= max && !CONTROL.test(v) ? v : null
}
const optDns = (v: unknown): string | null => (v === undefined || v === "" ? "" : isUnicastIpv4(v) ? v : null)
const optDns6 = (v: unknown): string | null => (v === undefined || v === "" ? "" : isIpv6(v) ? v.toLowerCase() : null)
const bool = (v: unknown, fallback: boolean): boolean | null => (v === undefined ? fallback : typeof v === "boolean" ? v : null)
const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null)

const WAN_TYPES: WanDialType[] = ["dynamic_ip", "static_ip", "pppoe"]

export function parseWanUpdate(b: Body): WanUpdate | null {
  const dialType = b.dialType as WanDialType
  if (!WAN_TYPES.includes(dialType)) return null
  const autoDns = dialType === "static_ip" ? false : bool(b.autoDns, true)
  const dns1 = optDns(b.dns1)
  const dns2 = optDns(b.dns2)
  if (autoDns === null || dns1 === null || dns2 === null) return null
  if (!autoDns && !dns1) return null
  const u: WanUpdate = { dialType, autoDns, dns1: autoDns ? "" : dns1, dns2: autoDns ? "" : dns2 }
  if (b.mtu !== undefined) {
    const mtu = int(b.mtu, 576, dialType === "pppoe" ? 1492 : 1500)
    if (mtu === null) return null
    u.mtu = mtu
  }
  if (dialType === "static_ip") {
    const bits = maskBits(b.mask)
    if (!isUnicastIpv4(b.ip) || !isUnicastIpv4(b.gateway) || bits === null || bits < 1 || bits > 30) return null
    if (b.ip === b.gateway || !inSubnet(b.gateway, b.ip, b.mask as string)) return null
    const { network, broadcast } = subnetOf(b.ip, b.mask as string)
    if ([network, broadcast].includes(ipToInt(b.ip))) return null
    Object.assign(u, { ip: b.ip, mask: b.mask, gateway: b.gateway })
  }
  if (dialType === "pppoe") {
    const user = text(b.pppoeUsername, 128)
    if (!user) return null
    u.pppoeUsername = user
    if (b.pppoePassword !== undefined) {
      const pass = text(b.pppoePassword, 128)
      if (!pass) return null
      u.pppoePassword = pass
    }
  }
  return u
}

export function parseVlanUpdate(b: Body): VlanUpdate | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  const id = int(b.id, 1, 4094)
  const priority = b.priority === undefined ? 0 : int(b.priority, 0, 7)
  return id === null || priority === null ? null : { enable: true, id, priority }
}

const V6_TYPES: Ipv6DialType[] = ["dynamic_ipv6", "pppoev6", "6to4", "bridge"]
const V6_ADDR: Ipv6AddrType[] = ["auto", "stateful", "stateless", "non_address"]
const V6_LAN: Ipv6LanAssign[] = ["slaac", "dhcpv6", "rdnss", "nd_proxy"]

export function parseIpv6Update(b: Body): Ipv6Update | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  const dialType = b.dialType as Ipv6DialType
  if (!V6_TYPES.includes(dialType)) return null
  const u: Ipv6Update = { enable: true, dialType }
  if (dialType === "bridge") return u
  const autoDns = bool(b.autoDns, true)
  const dns1 = optDns6(b.dns1)
  const dns2 = optDns6(b.dns2)
  if (autoDns === null || dns1 === null || dns2 === null || (!autoDns && !dns1)) return null
  Object.assign(u, { autoDns, dns1: autoDns ? "" : dns1, dns2: autoDns ? "" : dns2 })
  if (b.lanAssign !== undefined) {
    if (!V6_LAN.includes(b.lanAssign as Ipv6LanAssign)) return null
    u.lanAssign = b.lanAssign as Ipv6LanAssign
  }
  if (dialType === "dynamic_ipv6" || dialType === "pppoev6") {
    if (b.addrType !== undefined) {
      if (!V6_ADDR.includes(b.addrType as Ipv6AddrType)) return null
      u.addrType = b.addrType as Ipv6AddrType
    }
    const pd = bool(b.prefixDelegation, true)
    if (pd === null) return null
    u.prefixDelegation = pd
  }
  if (dialType === "pppoev6") {
    const share = bool(b.shareIpv4, true)
    if (share === null) return null
    u.shareIpv4 = share
    if (!share) {
      const user = text(b.pppoeUsername, 128)
      if (!user) return null
      u.pppoeUsername = user
      if (b.pppoePassword !== undefined) {
        const pass = text(b.pppoePassword, 128)
        if (!pass) return null
        u.pppoePassword = pass
      }
    }
  }
  return u
}

export function parseLanUpdate(b: Body): LanUpdate | null {
  return isIpv4(b.ip) && isIpv4(b.mask) ? { ip: b.ip, mask: b.mask } : null
}

export function parseDhcpUpdate(b: Body): DhcpUpdate | null {
  const dns1 = optDns(b.dns1)
  const dns2 = optDns(b.dns2)
  if (!isIpv4(b.start) || !isIpv4(b.end) || dns1 === null || dns2 === null) return null
  return { start: b.start, end: b.end, dns1, dns2 }
}

export function parseDmzUpdate(b: Body): { enable: boolean; ip?: string } | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  return isUnicastIpv4(b.ip) ? { enable: true, ip: b.ip } : null
}

const PROVIDERS: DdnsProvider[] = ["tp_link", "no_ip", "dynamic"]
/** Update intervals (hours) the Deco app offers; -1 = never. */
export const DDNS_INTERVALS = [1, 6, 12, 24, 48, 72, -1]
export const TP_DDNS_SUFFIX = ".tplinkdns.com"
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/

export function parseDdnsUpdate(b: Body): DdnsUpdate | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  const provider = b.provider as DdnsProvider
  if (!PROVIDERS.includes(provider) || typeof b.domain !== "string") return null
  const domain = b.domain.trim().toLowerCase()
  if (provider === "tp_link") {
    const prefix = domain.endsWith(TP_DDNS_SUFFIX) ? domain.slice(0, -TP_DDNS_SUFFIX.length) : domain
    return LABEL.test(prefix) ? { enable: true, provider, domain: prefix + TP_DDNS_SUFFIX } : null
  }
  if (!HOSTNAME.test(domain)) return null
  const username = text(b.username, 64)
  if (!username) return null
  const u: DdnsUpdate = { enable: true, provider, domain, username }
  if (b.password !== undefined) {
    const password = text(b.password, 64)
    if (!password) return null
    u.password = password
  }
  const interval = b.interval === undefined ? 24 : (b.interval as number)
  if (!DDNS_INTERVALS.includes(interval)) return null
  u.interval = interval
  if (provider === "no_ip") {
    const wb = bool(b.wanBinding, false)
    if (wb === null) return null
    u.wanBinding = wb
  }
  return u
}

export function parseMode(b: Body): string | null {
  return typeof b.mode === "string" && /^[A-Za-z0-9_]{1,32}$/.test(b.mode) ? b.mode : null
}
