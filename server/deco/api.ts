import type { BandKey, Client, DecoNode, LogsResponse, Overview, Performance, WanInfo, WifiBand, WifiNetwork, WifiUpdate } from "../../shared/types.ts"
import { DecoTransport } from "./transport.ts"

export interface DecoApi {
  readonly host: string
  readonly demo: boolean
  login(): Promise<void>
  overview(): Promise<Overview>
  updateWifi(update: WifiUpdate): Promise<void>
  reboot(macs?: string[]): Promise<void>
  logs(): Promise<LogsResponse>
  raw(path: string, payload: unknown): Promise<unknown>
  logout(): Promise<void>
}

type Raw = Record<string, any>

const b64 = (s: unknown): string => {
  if (typeof s !== "string" || !s) return ""
  try {
    const decoded = Buffer.from(s, "base64").toString("utf8")
    // Some firmwares return plain text; only accept clean round-trips.
    return Buffer.from(decoded, "utf8").toString("base64").replace(/=+$/, "") === s.replace(/=+$/, "") ? decoded : s
  } catch {
    return s
  }
}
const toB64 = (s: string) => Buffer.from(s, "utf8").toString("base64")
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0)
const normMac = (m: unknown) => String(m ?? "").toUpperCase().replace(/:/g, "-")

function mapNode(d: Raw): DecoNode {
  const name = b64(d.custom_nickname) || b64(d.nickname) || d.device_model || "Deco"
  return {
    mac: normMac(d.mac),
    ip: d.device_ip ?? "",
    model: [d.device_model, d.hardware_ver].filter(Boolean).join(" ").trim() || "Deco",
    name: name.replace(/_/g, " "),
    role: d.role === "master" ? "master" : "slave",
    online: d.group_status ? d.group_status === "connected" : true,
    internetOnline: d.inet_status === "online",
    hardwareVersion: d.hardware_ver ?? "",
    firmwareVersion: d.software_ver ?? "",
    signal: d.signal_level ?? {},
    backhaul: Array.isArray(d.connection_type) ? d.connection_type : [],
    parentMac: d.parent_device_id ? normMac(d.parent_device_id) : undefined,
    clientCount: 0,
    newVersion: d.need_to_upgrade || (d.new_version && d.new_version !== d.software_ver) ? String(d.new_version || "") || undefined : undefined,
  }
}

function mapClient(c: Raw, nodeMac?: string): Client {
  const conn = String(c.connection_type ?? (c.wire_type === "wired" ? "wired" : ""))
  return {
    mac: normMac(c.mac),
    name: b64(c.name) || c.mac,
    ip: c.ip ?? "",
    online: c.online !== false,
    connectionType: conn,
    network: c.interface ?? "main",
    clientType: c.client_type ?? "other",
    wired: c.wire_type === "wired" || conn === "wired",
    upSpeed: num(c.up_speed),
    downSpeed: num(c.down_speed),
    nodeMac,
  }
}

function mapWifiNet(n: Raw | undefined): WifiNetwork | undefined {
  if (!n) return undefined
  return {
    enable: Boolean(n.enable),
    ssid: b64(n.ssid),
    password: b64(n.password),
    hidden: n.enable_hide_ssid,
    channel: n.channel,
    channelWidth: n.channel_width,
    mode: n.mode,
  }
}

export class RealDecoApi implements DecoApi {
  readonly demo = false
  private t: DecoTransport
  private cache?: { at: number; data: Promise<Overview> }

  constructor(host: string, password: string) {
    this.t = new DecoTransport(host, password)
  }

  get host() {
    return this.t.base
  }

  login() {
    return this.t.login()
  }

  private read<T = Raw>(path: string, params?: unknown) {
    return this.t.request<T>(path, params ? { operation: "read", params } : { operation: "read" })
  }

  private async optional<T>(p: Promise<T>): Promise<T | null> {
    try {
      return await p
    } catch (err) {
      console.warn("[deco]", (err as Error).message)
      return null
    }
  }

  overview(): Promise<Overview> {
    // Small cache so several open tabs don't hammer the router.
    if (this.cache && Date.now() - this.cache.at < 2500) return this.cache.data
    const data = this.fetchOverview()
    this.cache = { at: Date.now(), data }
    data.catch(() => (this.cache = undefined))
    return data
  }

  private async fetchOverview(): Promise<Overview> {
    const devices = await this.read<Raw>("admin/device?form=device_list")
    const rawNodes: Raw[] = devices?.device_list ?? []
    const nodes: DecoNode[] = rawNodes.map(mapNode)

    // Ask each Deco for its own clients so we know who is attached where.
    const byMac = new Map<string, Client>()
    for (const d of rawNodes) {
      const res = await this.optional(this.read<Raw>("admin/client?form=client_list", { device_mac: d.mac }))
      for (const c of res?.client_list ?? []) byMac.set(normMac(c.mac), mapClient(c, normMac(d.mac)))
    }
    if (byMac.size === 0) {
      const res = await this.optional(this.read<Raw>("admin/client?form=client_list", { device_mac: "default" }))
      for (const c of res?.client_list ?? []) byMac.set(normMac(c.mac), mapClient(c))
    }
    const clients = [...byMac.values()]
    for (const n of nodes) n.clientCount = clients.filter((c) => c.nodeMac === n.mac && c.online).length

    const wanRaw = await this.optional(this.read<Raw>("admin/network?form=wan_ipv4"))
    const perfRaw = await this.optional(this.read<Raw>("admin/network?form=performance"))
    const wlanRaw = await this.optional(this.read<Raw>("admin/wireless?form=wlan"))

    const master = nodes.find((n) => n.role === "master")
    const wan: WanInfo | null = wanRaw
      ? {
          connected: master ? master.internetOnline : Boolean(wanRaw.wan?.ip_info?.ip),
          dialType: wanRaw.wan?.dial_type ?? "",
          ip: wanRaw.wan?.ip_info?.ip ?? "",
          mask: wanRaw.wan?.ip_info?.mask ?? "",
          gateway: wanRaw.wan?.ip_info?.gateway ?? "",
          dns1: wanRaw.wan?.ip_info?.dns1 ?? "",
          dns2: wanRaw.wan?.ip_info?.dns2 ?? "",
          mac: wanRaw.wan?.ip_info?.mac ?? "",
          lanIp: wanRaw.lan?.ip_info?.ip ?? "",
          lanMask: wanRaw.lan?.ip_info?.mask ?? "",
          lanMac: wanRaw.lan?.ip_info?.mac ?? "",
        }
      : null

    const performance: Performance | null = perfRaw ? { cpu: num(perfRaw.cpu_usage), mem: num(perfRaw.mem_usage) } : null

    const wifi: WifiBand[] = []
    for (const band of ["band2_4", "band5_1", "band5_2", "band6"] as BandKey[]) {
      const b = wlanRaw?.[band]
      if (!b?.host) continue
      wifi.push({ band, host: mapWifiNet(b.host)!, guest: mapWifiNet(b.guest), backhaulChannel: b.backhaul?.channel })
    }

    return { host: this.host, demo: false, fetchedAt: Date.now(), nodes, clients, wan, performance, wifi }
  }

  async updateWifi(u: WifiUpdate) {
    const current = await this.read<Raw>("admin/wireless?form=wlan")
    const bands = (u.bands ?? (["band2_4", "band5_1", "band5_2", "band6"] as BandKey[])).filter((b) => current?.[b]?.[u.network])
    const patch: Raw = {}
    if (u.enable !== undefined) patch.enable = u.enable
    if (u.ssid !== undefined) patch.ssid = toB64(u.ssid)
    if (u.password !== undefined) patch.password = toB64(u.password)
    if (u.hidden !== undefined) patch.enable_hide_ssid = u.hidden
    const params: Raw = {}
    for (const b of bands) params[b] = { [u.network]: patch }
    await this.t.request("admin/wireless?form=wlan", { operation: "write", params })
    this.cache = undefined
  }

  async reboot(macs?: string[]) {
    const devices = await this.read<Raw>("admin/device?form=device_list")
    const wanted = macs?.length ? new Set(macs.map(normMac)) : null
    const list: string[] = (devices?.device_list ?? []).map((d: Raw) => d.mac).filter((m: string) => !wanted || wanted.has(normMac(m)))
    if (!list.length) throw new Error("Nenhum Deco corresponde ao pedido")
    await this.t.request("admin/device?form=system", { operation: "reboot", params: { mac_list: list.map((mac) => ({ mac })) } })
  }

  /**
   * System log, as the Deco's own web UI loads it: "build" prepares the log for a
   * severity level, then it is read in pages of 100.
   */
  async logs(): Promise<LogsResponse> {
    const form = "admin/log_export?form=feedback_log"
    await this.t.request(form, { operation: "build", params: { level: 5 } })
    const res = await this.t.request<Raw>(form, { operation: "read", params: { index: 0, limit: 100 } })
    const list: Raw[] = Array.isArray(res?.logList) ? res.logList : []
    return {
      total: num(res?.totalNum) || list.length,
      entries: list.map((l) => ({
        time: String(l.time ?? ""),
        level: String(l.level ?? ""),
        type: String(l.type ?? ""),
        content: String(l.content ?? ""),
      })),
    }
  }

  raw(path: string, payload: unknown) {
    return this.t.request(path.replace(/^\/+/, ""), payload)
  }

  logout() {
    return this.t.logout()
  }
}
