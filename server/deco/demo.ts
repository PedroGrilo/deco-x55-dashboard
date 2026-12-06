import type { BlockedClient, Client, DecoNode, FirmwareJob, FirmwareNode, IotNetwork, LogsResponse, Overview, PortForward, PortForwardInput, Reservation, TimeSettings, WifiBand, WifiUpdate } from "../../shared/types.ts"
import { timezoneOffset } from "../../shared/timezones.ts"
import { DecoError, sleep, type DecoApi } from "./common.ts"

/** Fake router used when logging in with host "demo" — handy to try the UI. */
export class DemoDecoApi implements DecoApi {
  readonly host = "demo"
  readonly demo = true
  private wifi: WifiBand[] = [
    {
      band: "band2_4",
      host: { enable: true, ssid: "Casa", password: "supersecreta", channel: 6, channelWidth: "20/40MHz", mode: "11axg" },
      guest: { enable: false, ssid: "Casa-Guest", password: "convidados123" },
    },
    {
      band: "band5_1",
      host: { enable: true, ssid: "Casa", password: "supersecreta", channel: 44, channelWidth: "80MHz", mode: "11axa" },
      guest: { enable: false, ssid: "Casa-Guest", password: "convidados123" },
      backhaulChannel: 44,
    },
  ]
  private iot: IotNetwork = { enable: true, ssid: "Casa-IoT", password: "casainteligente", enable2g: true, enable5g: false }
  private tz = { continent: "Europe", region: "Lisbon" }
  private job: FirmwareJob = { phase: "idle", progress: 0 }
  private nodes: DecoNode[] = [
    {
      mac: "50-91-E3-AA-10-01", ip: "192.168.1.254", model: "X55 3.0", name: "Sala", role: "master", online: true,
      internetOnline: true, hardwareVersion: "3.0", firmwareVersion: "1.3.2 Build 20250312 Rel. 55712",
      signal: {}, backhaul: [], clientCount: 0,
    },
    {
      mac: "50-91-E3-AA-10-02", ip: "192.168.1.137", model: "X55 3.0", name: "Escritório", role: "slave", online: true,
      internetOnline: true, hardwareVersion: "3.0", firmwareVersion: "1.3.2 Build 20250312 Rel. 55712",
      signal: { band2_4: "good", band5: "good" }, backhaul: ["band5"], parentMac: "50-91-E3-AA-10-01", clientCount: 0,
      newVersion: "1.4.0 Build 20260801 Rel. 61203",
    },
  ]
  private clients: Client[] = [
    ["iPhone do Pedro", "phone", "band5", 0], ["MacBook Pro", "pc", "band5", 1], ["Samsung TV", "tv", "band5", 0],
    ["PlayStation 5", "game_console", "wired", 0], ["Servidor Home", "server", "wired", 1], ["Echo Dot", "speaker", "band2_4", 0],
    ["iPad", "tablet", "band5", 1], ["Lâmpada Sala", "iot_device", "band2_4", 0], ["Impressora HP", "printer", "band2_4", 1],
    ["Pixel 8", "phone", "band5", 1], ["Robot Aspirador", "iot_device", "band2_4", 0], ["Apple Watch", "watch", "band2_4", 0],
  ].map(([name, type, conn, node], i) => ({
    mac: `A4-83-E7-${(16 + i).toString(16).toUpperCase()}-${(40 + i * 7).toString(16).toUpperCase()}-${(90 + i * 3).toString(16).toUpperCase()}`,
    name: name as string,
    ip: `192.168.1.${20 + i * 3}`,
    online: i !== 11,
    connectionType: conn as string,
    network: i === 10 ? "guest" : "main",
    clientType: type as string,
    wired: conn === "wired",
    upSpeed: 0,
    downSpeed: 0,
    nodeMac: this.nodes[node as number].mac,
  }))

  private blockList: BlockedClient[] = [{ mac: "3C-22-FB-0A-77-19", name: "Telemóvel desconhecido", clientType: "phone" }]
  private reserved: Reservation[] = []
  private account?: string = "owner@example.com"
  private forwards: PortForward[] = [
    { id: "1", name: "Plex", protocol: "TCP", externalPort: "32400", internalIp: "192.168.1.20", internalPort: "32400" },
    { id: "2", name: "Minecraft", protocol: "ALL", externalPort: "25565", internalIp: "192.168.1.31", internalPort: "25565" },
  ]
  private nextForwardId = 3
  private seeded = false

  async login() {
    if (!this.seeded) {
      this.seeded = true
      this.reserved = [
        { mac: this.clients[4].mac, ip: this.clients[4].ip },
        { mac: this.clients[8].mac, ip: this.clients[8].ip },
      ]
    }
  }

  async overview(): Promise<Overview> {
    const t = Date.now() / 1000
    for (const [i, c] of this.clients.entries()) {
      if (i === 11) c.online = Math.floor(t / 45) % 2 === 0
      if (!c.online) {
        c.downSpeed = c.upSpeed = 0
        continue
      }
      const heavy = i === 2 || i === 1 || i === 4
      const wave = (Math.sin(t / 7 + i) + 1) / 2
      c.downSpeed = Math.round((heavy ? 2_500_000 : 60_000) * wave * (0.6 + Math.random() * 0.8))
      c.upSpeed = Math.round(c.downSpeed * (0.08 + Math.random() * 0.1))
    }
    for (const n of this.nodes) n.clientCount = this.clients.filter((c) => c.nodeMac === n.mac && c.online).length
    return {
      host: "demo",
      demo: true,
      fetchedAt: Date.now(),
      nodes: structuredClone(this.nodes),
      // Like the real router: only clients that are online right now (the dashboard remembers the rest).
      clients: structuredClone(this.clients.filter((c) => c.online && !this.blockList.some((b) => b.mac === c.mac))),
      wan: {
        connected: true, dialType: "dynamic_ip", ip: "85.244.31.118", mask: "255.255.255.0", gateway: "85.244.31.1",
        dns1: "1.1.1.1", dns2: "8.8.8.8", mac: "50-91-E3-AA-10-00", lanIp: "192.168.1.254", lanMask: "255.255.255.0",
        lanMac: "50-91-E3-AA-10-01",
      },
      performance: { cpu: 0.12 + Math.random() * 0.15, mem: 0.48 + Math.random() * 0.04 },
      wifi: structuredClone(this.wifi),
      iot: { ...this.iot },
    }
  }

  async updateWifi(u: WifiUpdate) {
    if (u.network === "iot") {
      if (u.enable !== undefined) this.iot.enable = u.enable
      if (u.ssid !== undefined) this.iot.ssid = u.ssid
      if (u.password !== undefined) this.iot.password = u.password
      if (u.enable5g !== undefined) this.iot.enable5g = u.enable5g
      return
    }
    for (const b of this.wifi) {
      if (u.bands && !u.bands.includes(b.band)) continue
      const net = u.network === "host" ? b.host : b.guest
      if (!net) continue
      if (u.enable !== undefined) net.enable = u.enable
      if (u.ssid !== undefined) net.ssid = u.ssid
      if (u.password !== undefined) net.password = u.password
      if (u.hidden !== undefined) net.hidden = u.hidden
    }
  }

  async reboot() {}

  async time(): Promise<TimeSettings> {
    const offset = timezoneOffset(this.tz.continent, this.tz.region) ?? 0
    const d = new Date(Date.now() + offset * 60_000)
    const pad = (n: number) => String(n).padStart(2, "0")
    return {
      ...this.tz,
      offset,
      time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`,
      date: `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`,
    }
  }

  async setTime(continent: string, region: string) {
    if (timezoneOffset(continent, region) === undefined) throw new DecoError("bad_request", "Unknown time zone", 400)
    this.tz = { continent, region }
  }

  async firmwareCheck(): Promise<FirmwareNode[]> {
    await sleep(1200)
    return this.nodes.map((n) => ({ mac: n.mac, name: n.name, current: n.firmwareVersion, newVersion: n.newVersion, needUpgrade: Boolean(n.newVersion) }))
  }

  firmwareJob(): FirmwareJob {
    return { ...this.job }
  }

  async firmwareStart() {
    if (this.job.phase === "downloading" || this.job.phase === "upgrading") throw new DecoError("busy", "A firmware update is already running", 409)
    if (!this.nodes.some((n) => n.newVersion)) throw new DecoError("no_update", "No firmware update is available", 409)
    this.job = { phase: "downloading", progress: 0, startedAt: Date.now() }
    void (async () => {
      while (this.job.progress < 100) {
        await sleep(700)
        this.job = { ...this.job, progress: Math.min(100, this.job.progress + 9) }
      }
      this.job = { ...this.job, phase: "upgrading", readyAt: Date.now() + 20_000 }
      await sleep(20_000)
      for (const n of this.nodes) {
        if (n.newVersion) n.firmwareVersion = n.newVersion
        n.newVersion = undefined
      }
      this.job = { ...this.job, phase: "done" }
    })()
  }

  async logs(): Promise<LogsResponse> {
    const samples: [string, string, string][] = [
      ["INFO", "DHCP", "DHCPS: Send ACK to 192.168.1.23"],
      ["NOTICE", "WIFI", "Station A4-83-E7-12-36-60 associated on 5 GHz"],
      ["INFO", "MESH", "Backhaul link quality: good (5 GHz)"],
      ["WARNING", "WAN", "WAN lease renewed, gateway 85.244.31.1"],
      ["INFO", "SYSTEM", "NTP time synchronised"],
      ["NOTICE", "WIFI", "Station A4-83-E7-1B-8F-A1 disassociated"],
      ["ERROR", "CLOUD", "Cloud connection retry in 30s"],
    ]
    const now = Date.now()
    const entries = Array.from({ length: 40 }, (_, i) => {
      const [level, type, content] = samples[i % samples.length]
      return { time: new Date(now - i * 137_000).toISOString().replace("T", " ").slice(0, 19), level, type, content }
    })
    return { entries, total: entries.length }
  }

  async renameClient(mac: string, name: string) {
    const c = this.clients.find((x) => x.mac === mac && x.online)
    if (!c) throw new DecoError("client_not_online", "The client must be online to rename it on the router", 409)
    c.name = name
  }

  async blocked() {
    return structuredClone(this.blockList)
  }

  async block(c: BlockedClient) {
    if (!this.blockList.some((b) => b.mac === c.mac)) this.blockList.push({ ...c })
  }

  async unblock(mac: string) {
    this.blockList = this.blockList.filter((b) => b.mac !== mac)
  }

  async reservations() {
    await this.login()
    return structuredClone(this.reserved)
  }

  private assertFreeIp(ip: string, mac: string) {
    if (this.reserved.some((r) => r.ip === ip && r.mac !== mac)) throw new DecoError("ip_conflict", "That IP is already used or reserved", 409)
  }

  async addReservation(r: Reservation) {
    await this.login()
    if (this.reserved.some((x) => x.mac === r.mac)) throw new DecoError("router_error", "The router returned error -1", 502, -1, { code: -1 })
    this.assertFreeIp(r.ip, r.mac)
    this.reserved.push({ ...r })
  }

  async modifyReservation(mac: string, ip: string) {
    await this.login()
    const cur = this.reserved.find((x) => x.mac === mac)
    if (!cur) throw new DecoError("no_reservation", "This client has no reserved IP", 404)
    this.assertFreeIp(ip, mac)
    cur.ip = ip
  }

  async removeReservation(mac: string) {
    await this.login()
    if (!this.reserved.some((x) => x.mac === mac)) throw new DecoError("no_reservation", "This client has no reserved IP", 404)
    this.reserved = this.reserved.filter((x) => x.mac !== mac)
  }

  setAccount(email: string | undefined) {
    this.account = email
  }

  async portForwards() {
    await this.login()
    if (!this.account) return { status: "needs_account" as const, rules: [], max: 16 }
    return { status: "ready" as const, account: this.account, rules: structuredClone(this.forwards), max: 16 }
  }

  private assertFreePort(r: PortForwardInput, id?: string) {
    const range = (s: string) => s.split("-").map(Number) as [number, number?]
    const [a1, b1 = a1] = range(r.externalPort)
    for (const f of this.forwards) {
      if (f.id === id) continue
      const [a2, b2 = a2] = range(f.externalPort)
      const sameProto = r.protocol === "ALL" || f.protocol === "ALL" || r.protocol === f.protocol
      if (sameProto && a1 <= b2 && a2 <= b1) throw new DecoError("router_error", "The router returned error -1", 502, -1, { code: -1 })
    }
  }

  async addPortForward(r: PortForwardInput) {
    await this.login()
    if (this.forwards.length >= 16) throw new DecoError("router_error", "The router returned error -1", 502, -1, { code: -1 })
    this.assertFreePort(r)
    this.forwards.push({ id: String(this.nextForwardId++), ...r })
  }

  async modifyPortForward(id: string, r: PortForwardInput) {
    await this.login()
    const cur = this.forwards.find((f) => f.id === id)
    if (!cur) throw new DecoError("no_port_forward", "That rule no longer exists", 404)
    this.assertFreePort(r, id)
    Object.assign(cur, r)
  }

  async removePortForward(id: string) {
    await this.login()
    if (!this.forwards.some((f) => f.id === id)) throw new DecoError("no_port_forward", "That rule no longer exists", 404)
    this.forwards = this.forwards.filter((f) => f.id !== id)
  }

  async raw(path: string, payload: unknown) {
    return { demo: true, path, echo: payload }
  }

  async logout() {}
}
