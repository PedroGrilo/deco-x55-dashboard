/**
 * Network settings over the router's local app channel (TMP). The shapes follow the Deco app's
 * beans (decompiled app 3.10.795): field names as Gson writes them, null fields left out,
 * credentials base64 (the app's Base64TypeAdapter), and each request built the way the app's
 * own screens build it.
 */
import type {
  DdnsProvider,
  DdnsSettings,
  DdnsUpdate,
  DhcpSettings,
  DhcpUpdate,
  Ipv6Settings,
  Ipv6Update,
  LanSettings,
  LanUpdate,
  ModeSettings,
  NetworkSettings,
  VlanSettings,
  VlanUpdate,
  WanSettings,
  WanUpdate,
} from "../../shared/types.ts"
import { b64, toB64 } from "./b64.ts"
import { DecoError } from "./common.ts"

type Raw = Record<string, any>

/** What each read returned (null when the router refused it, e.g. not offered in AP mode). */
export interface RawNetwork {
  ipv4: Raw | null
  ipv6: Raw | null
  vlan: Raw | null
  lan: Raw | null
  dhcp: Raw | null
  upnp: Raw | null
  dmz: Raw | null
  ddns: Raw | null
  mode: Raw | null
}

export const EMPTY_NETWORK: Omit<NetworkSettings, "status" | "account"> = {
  wan: null,
  vlan: null,
  ipv6: null,
  lan: null,
  dhcp: null,
  upnp: null,
  dmz: null,
  ddns: null,
  mode: null,
}

const str = (v: unknown) => (typeof v === "string" ? v : "")
/** The router writes 0.0.0.0 for "not set". */
const addr = (v: unknown) => {
  const s = str(v)
  return s === "0.0.0.0" ? "" : s
}
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const PROVIDERS: DdnsProvider[] = ["tp_link", "no_ip", "dynamic"]
/** isp_name the app writes for a VLAN ID the user typed (rather than a provider preset). */
const CUSTOM_VLAN = "Customized Internet VLAN ID"

function mapWan(r: Raw | null): WanSettings | null {
  const w = r?.wan
  if (!w || typeof w !== "object") return null
  const ip = w.ip_info ?? {}
  return {
    dialType: str(w.dial_type),
    autoDns: w.enable_auto_dns !== false,
    ip: addr(ip.ip),
    mask: addr(ip.mask),
    gateway: addr(ip.gateway),
    dns1: addr(ip.dns1),
    dns2: addr(ip.dns2),
    mtu: w.support_mtu_size ? numOrNull(w.mtu_size) : null,
    pppoeUsername: b64(w.user_info?.username),
    pppoePassword: Boolean(w.user_info?.password),
  }
}

function mapVlan(r: Raw | null): VlanSettings | null {
  const v = r?.vlan
  if (!v || typeof v !== "object") return null
  return { enable: Boolean(v.enable), id: numOrNull(v.id), priority: numOrNull(v.priority) ?? 0 }
}

function mapIpv6(r: Raw | null): Ipv6Settings | null {
  if (!r || typeof r !== "object" || (r.enable_ipv6 === undefined && !r.wan)) return null
  const w = r.wan ?? {}
  const l = r.lan ?? {}
  return {
    enable: Boolean(r.enable_ipv6),
    dialType: str(w.dial_type) || "dynamic_ipv6",
    addrType: str(w.get_addr_type) || "auto",
    autoDns: w.enable_auto_dns !== false,
    dns1: str(w.ip_info?.dns1),
    dns2: str(w.ip_info?.dns2),
    prefixDelegation: w.enable_prefix_delegation !== false,
    shareIpv4: w.enable_share_ipv4 !== false,
    pppoeUsername: b64(w.user_info?.username),
    pppoePassword: Boolean(w.user_info?.password),
    lanAssign: str(l.assigned_type) || "slaac",
    wanIp: str(w.ip_info?.ip),
    lanIp: str(l.ip),
    lanPrefix: str(l.prefix),
  }
}

function mapLan(r: Raw | null): LanSettings | null {
  const l = r?.lan_ip
  if (!l?.ip) return null
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
  return { ip: str(l.ip), mask: str(l.mask), wanIp: addr(list(r!.wan_ip)[0]), dnsServers: list(r!.dns_server_ip) }
}

function mapDhcp(r: Raw | null): DhcpSettings | null {
  if (!r?.start_ip) return null
  return {
    start: str(r.start_ip),
    end: str(r.end_ip),
    dns1: addr(r.dns1),
    dns2: addr(r.dns2),
    leaseMinutes: numOrNull(r.lease_time),
    inUse: numOrNull(r.ip_amount_in_use),
  }
}

function mapDdns(r: Raw | null): DdnsSettings | null {
  if (!r || typeof r !== "object") return null
  const i = r.ddns_info ?? {}
  const domain = str(i.domain_name)
  const provider = PROVIDERS.includes(i.mode) ? (i.mode as DdnsProvider) : domain.endsWith(".tplinkdns.com") ? "tp_link" : ""
  return {
    enable: Boolean(i.ddns_status),
    provider,
    domain,
    username: b64(i.username),
    password: Boolean(i.password),
    interval: numOrNull(i.update_interval),
    wanBinding: Boolean(i.wan_binding),
    status: ["connecting", "fail", "success"].includes(i.connection_status) ? i.connection_status : "",
    apChanged: Boolean(r.ap_changed),
  }
}

function mapMode(r: Raw | null): ModeSettings | null {
  if (!r?.mode) return null
  const list = Array.isArray(r.modeList) ? r.modeList.filter((m: unknown): m is string => typeof m === "string") : []
  return { mode: str(r.mode), available: list }
}

export function mapNetwork(raw: RawNetwork): Omit<NetworkSettings, "status" | "account"> {
  return {
    wan: mapWan(raw.ipv4),
    vlan: mapVlan(raw.vlan),
    ipv6: mapIpv6(raw.ipv6),
    lan: mapLan(raw.lan),
    dhcp: mapDhcp(raw.dhcp),
    upnp: typeof raw.upnp?.enable === "boolean" ? { enable: raw.upnp.enable } : null,
    dmz: raw.dmz && typeof raw.dmz === "object" ? { enable: Boolean(raw.dmz.enable), ip: addr(raw.dmz.ip) } : null,
    ddns: mapDdns(raw.ddns),
    mode: mapMode(raw.mode),
  }
}

/** Modes the dashboard offers when the router does not list them (Deco X-series: router or access point). */
export function availableModes(m: ModeSettings | null): string[] {
  if (m?.available.length) return m.available
  return m && !["Router", "AP"].includes(m.mode) ? [] : ["Router", "AP"]
}

// ---- Requests --------------------------------------------------------------------

/**
 * IPV4_SET params, as the app's Internet connection screen builds them: a fresh bean with only
 * the fields of the chosen type. PPPoE credentials go out only when they change (or when the
 * connection type changes), so the stored password is kept otherwise.
 */
export function wanParams(cur: Raw, u: WanUpdate): Raw {
  const sameType = cur.dial_type === u.dialType
  const wan: Raw = { dial_type: u.dialType }
  if (cur.support_mtu_size !== undefined) wan.support_mtu_size = cur.support_mtu_size
  // A different type has a different MTU limit: let the router pick its default unless one was asked for.
  if (u.mtu !== undefined) wan.mtu_size = u.mtu
  else if (sameType && typeof cur.mtu_size === "number") wan.mtu_size = cur.mtu_size
  if (u.dialType === "static_ip") {
    wan.ip_info = { ip: u.ip, mask: u.mask, gateway: u.gateway, dns1: u.dns1, dns2: u.dns2 }
  } else {
    wan.enable_auto_dns = u.autoDns
    if (!u.autoDns) wan.ip_info = { dns1: u.dns1, dns2: u.dns2 }
  }
  if (u.dialType === "pppoe") {
    if (!sameType && !u.pppoePassword) throw new DecoError("pppoe_password_required", "Enter the PPPoE password", 400)
    const user: Raw = {}
    if (!sameType || u.pppoeUsername !== b64(cur.user_info?.username)) user.username = toB64(u.pppoeUsername ?? "")
    if (u.pppoePassword) user.password = toB64(u.pppoePassword)
    if (Object.keys(user).length) wan.user_info = { ...user, auto_config: false }
  }
  return { wan }
}

/** VLAN_SET params: the app sends back the bean it read, with the VLAN fields changed and the IPTV ones dropped. */
export function vlanParams(cur: Raw, u: VlanUpdate): Raw {
  const v: Raw = { ...cur }
  for (const k of Object.keys(v)) if (k.startsWith("iptv_")) delete v[k]
  v.enable = u.enable
  if (u.enable) {
    v.isp_name = toB64(CUSTOM_VLAN)
    v.id = u.id
    v.priority = u.priority ?? 0
    v.tag_802_1q = cur.tag_802_1q ?? true
  } else {
    for (const k of ["isp_name", "id", "priority", "tag_802_1q"]) delete v[k]
  }
  return { vlan: v }
}

/**
 * IPV6_SET params, in the order to send them. Older firmwares (wan_version < 1) get the WAN part
 * first and the LAN part in a second request, like the app does.
 */
export function ipv6Params(cur: Raw, u: Ipv6Update): Raw[] {
  if (!u.enable) return [{ enable_ipv6: false }]
  const curWan: Raw = cur.wan ?? {}
  const v2 = Boolean(cur.lan)
  const wan: Raw = { dial_type: u.dialType }
  let lan: Raw | undefined
  if (u.dialType !== "bridge") {
    wan.enable_auto_dns = u.autoDns
    if (!u.autoDns) wan.ip_info = { dns1: u.dns1, dns2: u.dns2 }
    if (v2) lan = { assigned_type: u.lanAssign ?? cur.lan.assigned_type ?? "slaac" }
  }
  if (u.dialType === "dynamic_ipv6" || u.dialType === "pppoev6") {
    wan.get_addr_type = u.addrType ?? curWan.get_addr_type ?? "auto"
    if (v2) wan.enable_prefix_delegation = u.prefixDelegation ?? true
  }
  if (u.dialType === "pppoev6") {
    wan.enable_share_ipv4 = u.shareIpv4 ?? true
    if (u.shareIpv4 === false) {
      const sameType = curWan.dial_type === "pppoev6"
      if (!sameType && !u.pppoePassword && !curWan.user_info?.password) throw new DecoError("pppoe_password_required", "Enter the PPPoE password", 400)
      const user: Raw = {}
      if (!sameType || u.pppoeUsername !== b64(curWan.user_info?.username)) user.username = toB64(u.pppoeUsername ?? "")
      if (u.pppoePassword) user.password = toB64(u.pppoePassword)
      if (Object.keys(user).length) wan.user_info = user
    }
  }
  const full: Raw = { enable_ipv6: true, wan, ...(lan ? { lan } : {}) }
  const older = typeof cur.wan_version !== "number" || cur.wan_version < 1
  return older && lan ? [{ enable_ipv6: true, wan }, full] : [full]
}

export const lanParams = (u: LanUpdate): Raw => ({ lan_ip: { ip: u.ip, mask: u.mask } })

/** DHCP_SET params as the app's DHCP screen sends them on a Deco (no lease time; gateway as read). */
export const dhcpParams = (cur: Raw, u: DhcpUpdate): Raw => ({
  start_ip: u.start,
  end_ip: u.end,
  dns1: u.dns1,
  dns2: u.dns2,
  gateway: addr(cur.gateway),
  ip_amount_in_use: 0,
})

/** DMZ_SET params; switching it off keeps the last address, like the app. */
export function dmzParams(cur: Raw | null, u: { enable: boolean; ip?: string }): Raw {
  const ip = u.ip ?? addr(cur?.ip)
  return { enable: u.enable, ...(ip ? { ip } : {}) }
}

/**
 * DDNS_SET params: a bare DDNSInfoBean (no ddns_info wrapper). The stored password is reused when
 * the provider stays the same and no new one is given (it is already base64 as the router sent it).
 */
export function ddnsParams(cur: Raw | null, u: DdnsUpdate): Raw {
  if (!u.enable) return { ddns_status: false }
  const p: Raw = { ddns_status: true, mode: u.provider, connection_status: "connecting", domain_name: u.domain }
  if (u.provider === "tp_link") return p
  p.username = toB64(u.username ?? "")
  if (u.password) p.password = toB64(u.password)
  else if (cur?.password && cur.mode === u.provider) p.password = cur.password
  else throw new DecoError("ddns_password_required", "Enter the password for this DDNS account", 400)
  p.update_interval = u.interval ?? 24
  if (u.provider === "no_ip") p.wan_binding = Boolean(u.wanBinding)
  return p
}
