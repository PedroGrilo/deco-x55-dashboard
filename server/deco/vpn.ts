/**
 * VPN server and client over the router's local app channel (TMP). Shapes follow the Deco app's
 * beans (decompiled app 3.10.795, component/more/vpn and apps/feature/vpn):
 * - VPN_SERVER_INFO_GET {vpn_server, server_config: {<type>: {account_max_count, client_max_count}},
 *   server_list: [VPNServerBean]}. One server per protocol, identified by `type` only. An entry
 *   without a type holds the default WireGuard key pair.
 * - VPN_SERVER_ADD / _MODIFY take a fresh bean built from the form (name, username, password and
 *   psk in base64); the enable switch sends the cached server back with account_list [].
 * - Accounts: _ACCOUNT_ADD {type, account_list:[bean]}, _MODIFY with ids, _REMOVE {type, account_list:[id]}.
 * - VPN_CLIENT_INFO_SET takes partial beans: {enable}, {kill_enable}, {server_setting:{id}},
 *   {client_access:{type, add_client_list | remove_client_list}}.
 * - VPN_CLIENT_SERVER_* hold the servers the Deco can connect out to (ServerSettingBean; on the
 *   client side the WireGuard keys are base64 too).
 * Not yet exercised on real hardware.
 */
import { createHash } from "node:crypto"
import type { VpnAccountInput, VpnClientServer, VpnClientServerInput, VpnClientUpdate, VpnServer, VpnServerInput, VpnState, VpnType } from "../../shared/types.ts"
import { VPN_TYPES, parseWgConf } from "../../shared/vpn.ts"
import { DecoError } from "./common.ts"
import { b64, toB64 } from "./b64.ts"

type Raw = Record<string, any>

/** The X55 sends numbers as text ("51820"); the app's beans read both. */
const int = (v: unknown) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n) : undefined
}
const str = (v: unknown) => (typeof v === "string" ? v : undefined)
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined)
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [])
const normMac = (m: unknown) => String(m ?? "").toUpperCase().replace(/:/g, "-")

/** The app's limits when the router gives none. */
const DEFAULT_LIMITS: Record<VpnType, { accounts: number; clients: number }> = {
  openvpn: { accounts: 0, clients: 10 },
  wireguardvpn: { accounts: 16, clients: 10 },
  pptpvpn: { accounts: 16, clients: 10 },
  l2tpvpn: { accounts: 16, clients: 10 },
}

/** The app's default names when the name is left empty. */
export const DEFAULT_NAMES: Record<VpnType, string> = { openvpn: "OpenVPN", wireguardvpn: "WireGuard VPN", pptpvpn: "PPTP", l2tpvpn: "L2TP" }

// ---- dotted mask <-> prefix ----

const maskToPrefix = (mask: string) => {
  const n = mask.split(".").reduce((acc, o) => acc * 256 + (Number(o) & 255), 0)
  let bits = 0
  for (let i = 31; i >= 0 && n & (2 ** i); i--) bits++
  return bits
}
const prefixToMask = (p: number) => [24, 16, 8, 0].map((s) => (p === 0 ? 0 : ((0xffffffff << (32 - p)) >>> s) & 255)).join(".")

// ---- server ----

function mapServer(s: Raw, cfg: Raw | undefined): VpnServer {
  const type = s.type as VpnType
  const limits = DEFAULT_LIMITS[type]
  const out: VpnServer = {
    type,
    name: b64(s.name) || DEFAULT_NAMES[type],
    enable: s.enable !== false,
    accounts: list(s.account_list).map((a) => ({ id: String(a.id ?? ""), username: b64(a.username), ...(str(a.client_address) ? { clientAddress: a.client_address } : {}) })),
    connections: list(s.client_list).map((c) => ({ id: String(c.conn_id ?? ""), account: b64(c.account), ip: str(c.ip) ?? "", remoteIp: str(c.remote_ip) ?? "" })),
    maxAccounts: int(cfg?.account_max_count) ?? limits.accounts,
    maxClients: int(cfg?.client_max_count) ?? limits.clients,
  }
  const access = s.client_access_type === "home" || s.client_access_type === "internet" ? s.client_access_type : undefined
  if (type === "openvpn") {
    Object.assign(out, {
      access: access ?? "home",
      protocol: s.protocol === "tcp" ? "tcp" : "udp",
      port: int(s.port) ?? 1194,
      subnet: `${str(s.subnet) ?? "10.8.0.0"}/${str(s.mask) ? maskToPrefix(s.mask) : 24}`,
    })
  } else if (type === "wireguardvpn") {
    Object.assign(out, {
      access: access ?? "internet",
      tunnelIp: str(s.tunnel_ip) ?? "10.5.5.1/32",
      listenPort: int(s.listen_port) ?? 51820,
      allowDns: s.allow_dns !== false,
      keepAlive: int(s.persistent_keep_alive) ?? 25,
      ...(str(s.public_key) ? { publicKey: s.public_key } : {}),
    })
  } else if (type === "pptpvpn") {
    Object.assign(out, { clientIp: str(s.client_ip) ?? "10.0.0.11-10.0.0.20", netbios: s.net_bios_pass === true, unencrypted: s.unencrypted_access === true })
  } else {
    Object.assign(out, { clientIp: str(s.client_ip) ?? "10.9.0.11-10.9.0.20", ipsec: s.ipsec?.encryption !== false })
  }
  return out
}

export function mapServerInfo(r: Raw | null): VpnState["server"] {
  if (!r) return null
  const cfg: Raw = r.server_config ?? {}
  const servers = list(r.server_list)
    .filter((s) => VPN_TYPES.includes(s.type))
    .map((s) => mapServer(s, cfg[s.type]))
    .sort((a, b) => VPN_TYPES.indexOf(a.type) - VPN_TYPES.indexOf(b.type))
  // server_config lists the protocols this Deco offers; without it, offer them all.
  const offered = Object.keys(cfg).length ? VPN_TYPES.filter((t) => t in cfg) : VPN_TYPES
  return { address: (str(r.vpn_server) ?? "").replace(/\s*\(.*\)\s*$/, ""), servers, available: offered.filter((t) => !servers.some((s) => s.type === t)) }
}

export const rawServer = (r: Raw | null, type: VpnType): Raw | undefined => list(r?.server_list).find((s) => s.type === type)

/** The WireGuard key pair to use: the server's own, else the default pair the router offers. */
export function wgKeys(r: Raw | null): { private_key?: string; public_key?: string } {
  const s = rawServer(r, "wireguardvpn") ?? list(r?.server_list).find((x) => !x.type && x.private_key)
  return s ? { private_key: s.private_key, public_key: s.public_key } : {}
}

/** VPN_SERVER_ADD / _MODIFY: a fresh bean like the app's form for that protocol. */
export function serverParams(u: VpnServerInput, cur: Raw | undefined, keys: { private_key?: string; public_key?: string }): Raw {
  const base: Raw = { name: toB64(u.name.trim() || DEFAULT_NAMES[u.type]), type: u.type, enable: cur?.enable ?? true, client_list: [] }
  const accounts = list(cur?.account_list)
  switch (u.type) {
    case "openvpn": {
      const [subnet, prefix] = (u.subnet ?? "10.8.0.0/24").split("/")
      return { ...base, protocol: u.protocol ?? "udp", client_access_type: u.access ?? "home", port: u.port ?? 1194, subnet, mask: prefixToMask(Number(prefix)), account_list: [] }
    }
    case "wireguardvpn":
      if (!keys.private_key || !keys.public_key) throw new DecoError("vpn_no_keys", "The Deco did not give a WireGuard key pair", 409)
      return {
        ...base,
        client_access_type: u.access ?? "internet",
        account_list: accounts,
        tunnel_ip: u.tunnelIp ?? "10.5.5.1/32",
        listen_port: u.listenPort ?? 51820,
        allow_dns: u.allowDns ?? true,
        persistent_keep_alive: u.keepAlive ?? 25,
        ...keys,
      }
    case "pptpvpn":
      return { ...base, net_bios_pass: u.netbios ?? false, unencrypted_access: u.unencrypted ?? false, client_ip: u.clientIp ?? "10.0.0.11-10.0.0.20", account_list: accounts }
    case "l2tpvpn": {
      const psk = u.psk !== undefined ? toB64(u.psk) : cur?.ipsec?.psk
      return { ...base, ipsec: { encryption: u.ipsec ?? true, ...(psk ? { psk } : {}) }, client_ip: u.clientIp ?? "10.9.0.11-10.9.0.20", account_list: accounts }
    }
  }
}

/** The app's enable switch: the cached server with the new state, no keys and account_list []. */
export function enableParams(cur: Raw, enable: boolean): Raw {
  const keep = ["name", "type", "protocol", "client_access_type", "port", "subnet", "mask", "net_bios_pass", "unencrypted_access", "ipsec", "client_ip", "tunnel_ip", "listen_port", "allow_dns", "persistent_keep_alive"]
  const out: Raw = { enable, account_list: [] }
  for (const k of keep) if (cur[k] !== undefined && cur[k] !== null) out[k] = cur[k]
  // The app's bean holds these as Integer, so they go back as numbers even when the Deco sent text.
  for (const k of ["port", "listen_port", "persistent_keep_alive"]) if (int(out[k]) !== undefined) out[k] = int(out[k])
  return out
}

/** A PPTP / L2TP login, or a WireGuard peer built on the router's default peer. */
export function accountBean(type: VpnType, u: VpnAccountInput, wgDefault: Raw | null): Raw {
  if (type !== "wireguardvpn") return { username: toB64(u.username), ...(u.password !== undefined ? { password: toB64(u.password) } : {}) }
  return {
    username: toB64(u.username),
    client_address: str(wgDefault?.client_address) ?? "10.5.5.2/32",
    allowed_server_ips: str(wgDefault?.allowed_server_ips) ?? str(wgDefault?.client_address) ?? "10.5.5.2/32",
    allowed_client_ips: str(wgDefault?.allowed_client_ips) || "0.0.0.0/0",
    psk_enabled: wgDefault?.psk_enabled === true,
  }
}

/** OPENVPN_CERT_GET: the .ovpn text once the router has made it; null while it is still "generating". */
export function ovpnFromCert(r: Raw | null): string | null {
  if (!r || r.cert_status !== "success" || typeof r.cert !== "string") return null
  const text = Buffer.from(r.cert, "base64").toString("utf8")
  if (typeof r.md5 === "string" && r.md5 && createHash("md5").update(text).digest("hex") !== r.md5.toLowerCase()) {
    throw new DecoError("vpn_config_corrupt", "The OpenVPN file from the Deco did not match its checksum", 502)
  }
  return text
}

// ---- client ----

function mapClientServer(s: Raw): VpnClientServer {
  const endpoint = str(s.endpoint_address) ? `${s.endpoint_address}${int(s.endpoint_port) ? `:${s.endpoint_port}` : ""}` : ""
  return {
    id: String(s.id ?? ""),
    type: (VPN_TYPES.includes(s.type) ? s.type : "openvpn") as VpnType,
    name: b64(s.name) || DEFAULT_NAMES[s.type as VpnType] || String(s.type ?? ""),
    address: str(s.vpn_server) || endpoint || str(s.server_ip) || "",
    status: str(s.status) ?? "disconnected",
    ...(s.username ? { username: b64(s.username) } : {}),
    ...(str(s.encryption) ? { encryption: s.encryption } : {}),
    ...(s.filename ? { filename: b64(s.filename) } : {}),
  }
}

export function mapClient(info: Raw | null, servers: Raw | null): VpnState["client"] {
  if (!info) return null
  const access: Raw = info.client_access ?? {}
  return {
    settings: {
      enable: info.enable === true,
      killSwitch: info.kill_enable === true,
      serverId: info.server_setting?.id ? String(info.server_setting.id) : null,
      scope: access.type === "list" ? "list" : "all",
      clients: (Array.isArray(access.client_list) ? access.client_list : []).filter((m: unknown) => typeof m === "string").map(normMac),
    },
    servers: list(servers?.server_list).map(mapClientServer),
    maxServers: int(servers?.max_count) ?? 6,
  }
}

export const rawClientServer = (r: Raw | null, id: string): Raw | undefined => list(r?.server_list).find((s) => String(s.id) === id)

/** VPN_CLIENT_SERVER_ADD / _MODIFY: a fresh ServerSettingBean like the app's form (vendors "custom"). */
export function clientServerParams(u: VpnClientServerInput, cur: Raw | undefined, id?: string): Raw {
  const name = toB64(u.name.trim() || DEFAULT_NAMES[u.type])
  const secret = (v: string | undefined, key: string) => (v !== undefined ? toB64(v) : cur?.[key])
  const base: Raw = { ...(id ? { id } : {}), type: u.type, name }
  switch (u.type) {
    case "pptpvpn":
      return { ...base, vpn_server: u.address, username: toB64(u.username ?? ""), password: secret(u.password, "password"), encryption: u.encryption ?? "auto" }
    case "l2tpvpn":
      return { ...base, vpn_server: u.address, username: toB64(u.username ?? ""), password: secret(u.password, "password"), ipsec: { psk: u.psk !== undefined ? toB64(u.psk) : (cur?.ipsec?.psk ?? "") } }
    case "openvpn": {
      const text = u.ovpn
      const file = text !== undefined ? { filename: toB64(u.filename || "client.ovpn"), cert: toB64(text), md5: createHash("md5").update(text).digest("hex") } : { filename: cur?.filename, cert: cur?.cert, md5: cur?.md5 }
      if (!file.cert) throw new DecoError("vpn_file_required", "Choose the .ovpn file of the VPN", 400)
      return {
        ...base,
        vendors: "custom",
        ...(u.username ? { username: toB64(u.username) } : {}),
        ...(u.password !== undefined ? { password: toB64(u.password) } : cur?.password ? { password: cur.password } : {}),
        ...file,
      }
    }
    case "wireguardvpn": {
      const conf = u.wgConf !== undefined ? parseWgConf(u.wgConf) : null
      if (u.wgConf !== undefined && !conf) throw new DecoError("vpn_bad_conf", "That is not a WireGuard configuration", 400)
      if (!conf) {
        if (!cur) throw new DecoError("vpn_file_required", "Paste the WireGuard configuration", 400)
        // keep the stored tunnel, change only the name
        const keep: Raw = {}
        for (const k of ["vendors", "nat_enable", "private_key", "address", "dns1", "dns2", "mtu_size", "public_key", "allow_ips", "endpoint_address", "endpoint_port", "persistent_keep_alive", "ipsec"]) if (cur[k] !== undefined && cur[k] !== null) keep[k] = cur[k]
        return { ...base, ...keep }
      }
      return {
        ...base,
        vendors: "custom",
        nat_enable: true,
        private_key: toB64(conf.privateKey),
        address: conf.address,
        ...(conf.dns[0] ? { dns1: conf.dns[0] } : {}),
        ...(conf.dns[1] ? { dns2: conf.dns[1] } : {}),
        mtu_size: conf.mtu ?? 1420,
        public_key: toB64(conf.publicKey),
        allow_ips: conf.allowedIps,
        endpoint_address: conf.endpointHost,
        endpoint_port: conf.endpointPort,
        persistent_keep_alive: conf.keepAlive ?? 25,
        ...(conf.presharedKey ? { ipsec: { psk: toB64(conf.presharedKey) } } : {}),
      }
    }
  }
}

/** VPN_CLIENT_INFO_SET bodies, one per change, like the app's switches and lists. */
export function clientInfoParams(u: VpnClientUpdate): Raw[] {
  const out: Raw[] = []
  if (u.serverId !== undefined) out.push(u.enable === true ? { enable: true, server_setting: { id: u.serverId } } : { server_setting: { id: u.serverId } })
  else if (u.enable !== undefined) out.push({ enable: u.enable })
  if (u.serverId !== undefined && u.enable === false) out.push({ enable: false })
  if (u.killSwitch !== undefined) out.push({ kill_enable: u.killSwitch })
  if (u.scope !== undefined) out.push({ client_access: { type: u.scope } })
  if (u.add?.length) out.push({ client_access: { type: "list", add_client_list: u.add } })
  if (u.remove?.length) out.push({ client_access: { type: "list", remove_client_list: u.remove } })
  return out
}

/** The Deco app's VPN error codes (component/more/vpn/repository), as dashboard error keys. */
const VPN_CODES: Record<number, [key: string, message: string]> = {
  [-5401]: ["vpn_exists", "That entry already exists"],
  [-5402]: ["vpn_subnet_lan", "The VPN subnet overlaps the local network"],
  [-5403]: ["vpn_port_in_use", "That port is already used by port forwarding"],
  [-5404]: ["vpn_accounts_full", "No room for more accounts"],
  [-5405]: ["vpn_username_taken", "That username is already in use"],
  [-5406]: ["vpn_subnet_wan", "The VPN subnet overlaps the internet connection's network"],
  [-5407]: ["vpn_subnet_conflict", "The VPN subnet overlaps another VPN server"],
  [-5408]: ["vpn_subnet_conflict", "The VPN subnet overlaps another VPN server"],
  [-5409]: ["vpn_subnet_conflict", "The VPN subnet overlaps another VPN server"],
  [-5501]: ["vpn_servers_full", "No room for more VPNs"],
  [-5502]: ["vpn_name_taken", "That name is already in use"],
}

/** Swaps a VPN router error for its dashboard message; any other error passes through. */
export function vpnError(err: unknown): never {
  if (err instanceof DecoError && err.key === "router_error") {
    const code = Number(err.params.code)
    const known = VPN_CODES[code]
    if (known) throw new DecoError(known[0], known[1], 409)
    // -5410 … -5418: a WireGuard address clashes with another network or peer.
    if (code <= -5410 && code >= -5418) throw new DecoError("vpn_wg_ip_conflict", "A WireGuard address overlaps another network or peer", 409)
  }
  throw err
}
