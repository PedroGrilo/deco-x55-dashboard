import type { Client, DecoNode, LogsResponse, Overview, WifiBand, WifiUpdate } from "../../shared/types.ts"
import type { DecoApi } from "./api.ts"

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

  async login() {}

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
      clients: structuredClone(this.clients),
      wan: {
        connected: true, dialType: "dynamic_ip", ip: "85.244.31.118", mask: "255.255.255.0", gateway: "85.244.31.1",
        dns1: "1.1.1.1", dns2: "8.8.8.8", mac: "50-91-E3-AA-10-00", lanIp: "192.168.1.254", lanMask: "255.255.255.0",
        lanMac: "50-91-E3-AA-10-01",
      },
      performance: { cpu: 0.12 + Math.random() * 0.15, mem: 0.48 + Math.random() * 0.04 },
      wifi: structuredClone(this.wifi),
    }
  }

  async updateWifi(u: WifiUpdate) {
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

  async raw(path: string, payload: unknown) {
    return { demo: true, path, echo: payload }
  }

  async logout() {}
}
