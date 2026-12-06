import type {
  BandKey,
  BlockedClient,
  Client,
  DecoNode,
  FirmwareJob,
  FirmwareNode,
  IotNetwork,
  LogsResponse,
  Overview,
  Performance,
  PortForward,
  PortForwardInput,
  PortForwardState,
  PortProtocol,
  Reservation,
  TimeSettings,
  WanInfo,
  WifiBand,
  WifiNetwork,
  WifiUpdate,
} from "../../shared/types.ts"
import { timezoneOffset } from "../../shared/timezones.ts"
import { DecoError, sleep, type DecoApi } from "./common.ts"
import { DecoTransport } from "./transport.ts"
import { Op, TmpChannel } from "./tmp.ts"

export { sleep, type DecoApi }

/** Snapshots younger than this are served as they are. */
const FRESH_MS = 2500
/** Older ones are still served while a refresh runs; past this the caller waits. */
const STALE_MS = 30_000
const SLOW_MS = 30_000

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

/** The reservation form names its conflicts (IP_CONFLICT, IP_CONFLICT_WITH_LAN_IP, IP_CONFLICT_WITH_RSVR_IP). */
async function reservationErrors<T>(p: Promise<T>): Promise<T> {
  try {
    return await p
  } catch (err) {
    // The X55 answers a duplicate IP with -2401 rather than the IP_CONFLICT name other models use.
    if (err instanceof DecoError && err.key === "router_error" && Number(err.params.code) === -2401) {
      throw new DecoError("ip_conflict", "That IP is already used or reserved", 409)
    }
    if (err instanceof DecoError && err.key === "router_error" && /IP_CONFLICT/.test(String(err.params.code))) {
      const lan = /LAN_IP/.test(String(err.params.code))
      throw new DecoError(lan ? "ip_is_router" : "ip_conflict", lan ? "That IP is the router's own address" : "That IP is already used or reserved", 409)
    }
    throw err
  }
}

function mapPortForward(r: Raw): PortForward {
  const protocol = String(r.protocol ?? "ALL").toUpperCase() as PortProtocol
  return {
    id: String(r.port_forwarding_id ?? ""),
    name: b64(r.service_name) || String(r.service_type ?? ""),
    protocol: ["ALL", "TCP", "UDP"].includes(protocol) ? protocol : "ALL",
    externalPort: String(r.external_port ?? ""),
    internalIp: String(r.internal_ip ?? ""),
    internalPort: String(r.internal_port ?? ""),
  }
}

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

function mapIot(n: Raw | undefined): IotNetwork | null {
  if (!n) return null
  return {
    enable: Boolean(n.enable),
    ssid: b64(n.ssid),
    password: b64(n.password),
    enable2g: n.enable_2g !== false,
    enable5g: Boolean(n.enable_5g),
  }
}

export class RealDecoApi implements DecoApi {
  readonly demo = false
  private t: DecoTransport
  private cache?: { at: number; data: Overview }
  private inflight?: Promise<Overview>
  /** bumped by every change, so a fetch that started before it is not cached */
  private gen = 0
  private slow?: { at: number; wan: Raw | null; wlan: Raw | null }
  private perf?: { at: number; value: Raw }
  private perfInflight?: Promise<void>
  /** Deco MACs as the router spells them, from the last device list */
  private nodeMacs: string[] = []
  private job: FirmwareJob = { phase: "idle", progress: 0 }

  /** the Deco app's local channel (SSH + TMP): the only way this router manages port forwarding */
  private tmp: TmpChannel

  constructor(host: string, password: string) {
    this.t = new DecoTransport(host, password)
    this.tmp = new TmpChannel(host, password)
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

  /**
   * Stale-while-revalidate: the router answers slowly (about a second per request), so the dashboard gets the last snapshot straight away
   * and a refresh runs in the background. Only a missing or old snapshot is waited for.
   */
  overview(): Promise<Overview> {
    const age = this.cache ? Date.now() - this.cache.at : Infinity
    if (age < FRESH_MS) return Promise.resolve(this.cache!.data)
    const refresh = this.refresh()
    if (age < STALE_MS) {
      refresh.catch(() => {})
      return Promise.resolve(this.cache!.data)
    }
    return refresh
  }

  private refresh(): Promise<Overview> {
    if (this.inflight) return this.inflight
    const gen = this.gen
    const p = this.fetchOverview()
      .then((data) => {
        // A change made while this was running may not be in it: keep it out of the cache.
        if (gen === this.gen) this.cache = { at: Date.now(), data }
        return data
      })
      .finally(() => {
        if (this.inflight === p) this.inflight = undefined
      })
    this.inflight = p
    return p
  }

  /** After a change on the router: the next overview waits for fresh data. */
  private invalidate(slowToo = false) {
    this.gen++
    this.cache = undefined
    this.inflight = undefined
    if (slowToo) this.slow = undefined
  }

  /** WAN and Wi-Fi settings rarely change: read them every SLOW_MS instead of on every poll. */
  private async slowReads(): Promise<{ wan: Raw | null; wlan: Raw | null }> {
    if (this.slow && Date.now() - this.slow.at < SLOW_MS) return this.slow
    const [wan, wlan] = await Promise.all([
      this.optional(this.read<Raw>("admin/network?form=wan_ipv4")),
      this.optional(this.read<Raw>("admin/wireless?form=wlan")),
    ])
    // Don't keep a failed read for long.
    this.slow = { at: wan && wlan ? Date.now() : Date.now() - SLOW_MS + FRESH_MS, wan, wlan }
    return this.slow
  }

  /**
   * CPU/memory: the Deco takes 3-4 s to answer this one (it samples before replying),
   * so it never holds up a snapshot. It is refreshed on its own and the latest value is used.
   */
  private latestPerf(): Raw | null {
    if (!this.perfInflight && (!this.perf || Date.now() - this.perf.at > FRESH_MS)) {
      this.perfInflight = this.optional(this.read<Raw>("admin/network?form=performance"))
        .then((value) => {
          if (value) this.perf = { at: Date.now(), value }
        })
        .finally(() => (this.perfInflight = undefined))
    }
    return this.perf?.value ?? null
  }

  private clientList(mac: string) {
    return this.optional(this.read<Raw>("admin/client?form=client_list", { device_mac: mac }))
  }

  private async fetchOverview(): Promise<Overview> {
    const perfRaw = this.latestPerf()
    const slowP = this.slowReads()
    // The set of Decos rarely changes: ask the ones seen last time for their clients
    // while the device list is still on its way, instead of after it.
    const early = new Map(this.nodeMacs.map((mac) => [mac, this.clientList(mac)]))
    const devices = await this.read<Raw>("admin/device?form=device_list").catch((err) => {
      slowP.catch(() => {})
      throw err
    })
    const rawNodes: Raw[] = devices?.device_list ?? []
    const nodes: DecoNode[] = rawNodes.map(mapNode)
    this.nodeMacs = rawNodes.map((d) => String(d.mac))

    // Ask each Deco for its own clients so we know who is attached where (new Decos now).
    const [perClient, { wan: wanRaw, wlan: wlanRaw }] = await Promise.all([
      Promise.all(rawNodes.map((d) => early.get(String(d.mac)) ?? this.clientList(d.mac))),
      slowP,
    ])
    const byMac = new Map<string, Client>()
    rawNodes.forEach((d, i) => {
      for (const c of perClient[i]?.client_list ?? []) byMac.set(normMac(c.mac), mapClient(c, normMac(d.mac)))
    })
    if (byMac.size === 0) {
      const res = await this.optional(this.read<Raw>("admin/client?form=client_list", { device_mac: "default" }))
      for (const c of res?.client_list ?? []) byMac.set(normMac(c.mac), mapClient(c))
    }
    const clients = [...byMac.values()]
    for (const n of nodes) n.clientCount = clients.filter((c) => c.nodeMac === n.mac && c.online).length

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

    return { host: this.host, demo: false, fetchedAt: Date.now(), nodes, clients, wan, performance, wifi, iot: mapIot(wlanRaw?.iot?.host) }
  }

  async updateWifi(u: WifiUpdate) {
    const current = await this.read<Raw>("admin/wireless?form=wlan")
    if (u.network === "iot") {
      if (!current?.iot?.host) throw new DecoError("no_iot", "This Deco has no IoT network", 400)
      const patch: Raw = {}
      if (u.enable !== undefined) patch.enable = u.enable
      if (u.ssid !== undefined) patch.ssid = toB64(u.ssid)
      if (u.password !== undefined) patch.password = toB64(u.password)
      if (u.enable5g !== undefined) patch.enable_5g = u.enable5g
      await this.t.request("admin/wireless?form=wlan", { operation: "write", params: { iot: { host: patch } } })
      this.invalidate(true)
      return
    }
    const bands = (u.bands ?? (["band2_4", "band5_1", "band5_2", "band6"] as BandKey[])).filter((b) => current?.[b]?.[u.network])
    const patch: Raw = {}
    if (u.enable !== undefined) patch.enable = u.enable
    if (u.ssid !== undefined) patch.ssid = toB64(u.ssid)
    if (u.password !== undefined) patch.password = toB64(u.password)
    if (u.hidden !== undefined) patch.enable_hide_ssid = u.hidden
    const params: Raw = {}
    for (const b of bands) params[b] = { [u.network]: patch }
    await this.t.request("admin/wireless?form=wlan", { operation: "write", params })
    this.invalidate(true)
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

  async time(): Promise<TimeSettings> {
    const r = await this.read<Raw>("admin/device?form=timesetting")
    return {
      continent: String(r?.continent ?? ""),
      region: String(r?.tz_region ?? ""),
      offset: num(r?.timezone),
      time: String(r?.time ?? ""),
      date: String(r?.date ?? ""),
    }
  }

  /** Same fields the Deco's own "Time settings" page submits. */
  async setTime(continent: string, region: string) {
    const offset = timezoneOffset(continent, region)
    if (offset === undefined) throw new DecoError("bad_request", "Unknown time zone", 400)
    await this.t.request("admin/device?form=timesetting", { operation: "write", params: { timezone: String(offset), continent, tz_region: region } })
  }

  async firmwareCheck(): Promise<FirmwareNode[]> {
    const res = await this.t.request<Raw>("admin/cloud?form=firmware_status", { operation: "check" }, { slow: true })
    this.invalidate()
    const list: Raw[] = Array.isArray(res?.fw_list) ? res.fw_list : []
    return list.map((d) => {
      const node = mapNode(d)
      const need = Boolean(d.need_to_upgrade) && d.group_status !== "disconnected" && d.groupStatus !== "disconnected"
      return { mac: node.mac, name: node.name, current: node.firmwareVersion, newVersion: d.new_version ? String(d.new_version) : undefined, needUpgrade: need }
    })
  }

  firmwareJob(): FirmwareJob {
    return { ...this.job }
  }

  /**
   * The online update as the Deco web UI runs it: "download" on admin/cloud?form=firmware,
   * poll firmware_status until the download reaches 100 %, then send "upgrade". The Decos
   * install the image and reboot on their own.
   */
  async firmwareStart() {
    if (this.job.phase === "downloading" || this.job.phase === "upgrading") throw new DecoError("busy", "A firmware update is already running", 409)
    await this.t.request("admin/cloud?form=firmware", { operation: "download" }, { slow: true })
    this.job = { phase: "downloading", progress: 0, startedAt: Date.now() }
    void this.followFirmware()
  }

  private async followFirmware() {
    const fail = (error: string) => {
      this.job = { ...this.job, phase: "error", error }
    }
    let misses = 0
    const deadline = Date.now() + 20 * 60_000
    for (;;) {
      await sleep(3000)
      if (Date.now() > deadline) return fail("firmware_timeout")
      const st = await this.optional(this.read<Raw>("admin/cloud?form=firmware_status"))
      const status = String(st?.status ?? "")
      if (!st || status === "fail" || status === "preparing") {
        // The web UI gives up after 5 such answers in a row; allow a little more room.
        if (++misses >= 10) return fail("firmware_download_failed")
        continue
      }
      misses = 0
      this.job = { ...this.job, progress: Math.min(100, num(st.download_progress)) }
      if (num(st.download_progress) >= 100) break
    }
    try {
      const res = await this.t.request<Raw>("admin/cloud?form=firmware_status", { operation: "upgrade" }, { slow: true })
      const ms = (num(res?.upgrade_time) + num(res?.reboot_time)) * 1000 || 5 * 60_000
      this.invalidate()
      this.job = { ...this.job, phase: "upgrading", progress: 100, readyAt: Date.now() + ms }
      setTimeout(() => {
        if (this.job.phase === "upgrading") this.job = { ...this.job, phase: "done" }
      }, ms).unref()
    } catch (err) {
      console.error("[deco] firmware upgrade:", (err as Error).message)
      fail("firmware_upgrade_failed")
    }
  }

  // ---- Edits on the router (forms used by the Deco web/app API; payloads as documented
  // by github.com/roquerodrigo/tplink-deco-api and checked on an X55) ----

  async renameClient(mac: string, name: string) {
    const res = await this.read<Raw>("admin/client?form=client_list", { device_mac: "default" })
    const c = (res?.client_list ?? []).find((x: Raw) => normMac(x.mac) === normMac(mac))
    if (!c) throw new DecoError("client_not_online", "The client must be online to rename it on the router", 409)
    // Without user_set_name_type the firmware acknowledges the write but keeps the old name.
    await this.t.request("admin/client?form=client_list", {
      operation: "write",
      params: { client_list: [{ mac: c.mac, name: toB64(name), user_set_name_type: true, client_type: c.client_type ?? "other" }] },
    })
    this.invalidate()
  }

  async blocked(): Promise<BlockedClient[]> {
    const res = await this.t.request<Raw>("admin/client?form=black_list", { operation: "list" })
    // An empty list comes back as {} rather than [].
    const list: unknown[] = Array.isArray(res?.client_list) ? res.client_list : []
    return list.map((x) => {
      const o: Raw = typeof x === "string" ? { mac: x } : ((x ?? {}) as Raw)
      return { mac: normMac(o.mac), name: b64(o.name) || normMac(o.mac), clientType: o.client_type ?? "other" }
    })
  }

  async block(c: BlockedClient) {
    await this.t.request("admin/client?form=black_list", {
      operation: "block",
      params: { client_list: [{ mac: normMac(c.mac), name: toB64(c.name || normMac(c.mac)), client_type: c.clientType || "other" }] },
    })
    this.invalidate()
  }

  async unblock(mac: string) {
    await this.t.request("admin/client?form=black_list", { operation: "unblock", params: { client_list: [normMac(mac)] } })
    this.invalidate()
  }

  private async rawReservations(): Promise<Raw[]> {
    const res = await this.t.request<Raw>("admin/client?form=addr_reservation", { operation: "getlist" })
    return Array.isArray(res?.reservation_list) ? res.reservation_list : []
  }

  async reservations(): Promise<Reservation[]> {
    return (await this.rawReservations()).map((r) => ({ mac: normMac(r.mac), ip: String(r.ip ?? "") }))
  }

  async addReservation(r: Reservation) {
    await reservationErrors(this.t.request("admin/client?form=addr_reservation", { operation: "add", params: { reservation_list: [{ mac: normMac(r.mac), ip: r.ip }] } }))
  }

  async modifyReservation(mac: string, ip: string) {
    const cur = (await this.rawReservations()).find((r) => normMac(r.mac) === normMac(mac))
    if (!cur) throw new DecoError("no_reservation", "This client has no reserved IP", 404)
    await reservationErrors(
      this.t.request("admin/client?form=addr_reservation", {
        operation: "modify",
        params: { mac: cur.mac, ip, original_mac: cur.mac, original_ip: cur.ip },
      }),
    )
  }

  async removeReservation(mac: string) {
    const cur = (await this.rawReservations()).find((r) => normMac(r.mac) === normMac(mac))
    if (!cur) throw new DecoError("no_reservation", "This client has no reserved IP", 404)
    await this.t.request("admin/client?form=addr_reservation", { operation: "remove", params: { reservation_list: [cur.mac] } })
  }

  // ---- Port forwarding (TMP opcodes 16560–16563; bodies as the Deco app's PortForwardingBean) ----

  setAccount(email: string | undefined) {
    this.tmp.setAccount(email)
  }

  private rawPortForwards() {
    return this.tmp.run((c) => c.call<Raw>(Op.PORT_FORWARDING_LIST_GET, null))
  }

  async portForwards(): Promise<PortForwardState> {
    if (!this.tmp.account) return { status: "needs_account", rules: [], max: 16 }
    const res = await this.rawPortForwards()
    const list: Raw[] = Array.isArray(res?.port_forwarding_list) ? res.port_forwarding_list : []
    return { status: "ready", account: this.tmp.account, rules: list.map(mapPortForward), max: num(res?.port_forwarding_list_max_count) || 16 }
  }

  /** service_type spellings to try: the app sends the Gson enum name, which some firmwares (the X55) reject as -2303 */
  private serviceTypes: (string | undefined)[] = ["CUSTOM", "custom", undefined]

  /**
   * Sends an add/modify, trying the next service_type spelling while the router answers
   * -2303 ("Invalid Service Type."). A rejected request changes nothing; the first spelling
   * the router accepts is kept for later calls.
   */
  private async withServiceType(send: (serviceType: string | undefined) => Promise<unknown>) {
    for (let i = 0; i < this.serviceTypes.length; i++) {
      try {
        await send(this.serviceTypes[i])
        if (i > 0) this.serviceTypes = [this.serviceTypes[i]]
        return
      } catch (err) {
        const invalidType = err instanceof DecoError && err.key === "router_error" && Number(err.params.code) === -2303
        if (!invalidType || i === this.serviceTypes.length - 1) throw err
      }
    }
  }

  async addPortForward(r: PortForwardInput) {
    await this.withServiceType((serviceType) =>
      this.tmp.run((c) =>
        c.call(Op.PORT_FORWARDING_ADD, {
          ...(serviceType ? { service_type: serviceType } : {}),
          service_name: toB64(r.name),
          protocol: r.protocol,
          external_port: r.externalPort,
          internal_ip: r.internalIp,
          internal_port: r.internalPort,
        }),
      ),
    )
  }

  async modifyPortForward(id: string, r: PortForwardInput) {
    const res = await this.rawPortForwards()
    const cur = (Array.isArray(res?.port_forwarding_list) ? (res.port_forwarding_list as Raw[]) : []).find((x) => String(x.port_forwarding_id) === id)
    if (!cur) throw new DecoError("no_port_forward", "That rule no longer exists", 404)
    const fields = {
      service_name: toB64(r.name),
      protocol: r.protocol,
      external_port: r.externalPort,
      internal_ip: r.internalIp,
      internal_port: r.internalPort,
    }
    // Keep what the dashboard does not edit (service type as the router spelled it, external IP/subnet on models that have them).
    if (cur.service_type) {
      await this.tmp.run((c) => c.call(Op.PORT_FORWARDING_MODIFY, { ...cur, ...fields }))
      return
    }
    await this.withServiceType((serviceType) =>
      this.tmp.run((c) => c.call(Op.PORT_FORWARDING_MODIFY, { ...cur, ...(serviceType ? { service_type: serviceType } : {}), ...fields })),
    )
  }

  async removePortForward(id: string) {
    await this.tmp.run((c) => c.call(Op.PORT_FORWARDING_DELETE, { port_forwarding_id: id }))
  }

  raw(path: string, payload: unknown) {
    return this.t.request(path.replace(/^\/+/, ""), payload)
  }

  logout() {
    return this.t.logout()
  }
}
