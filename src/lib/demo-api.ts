/**
 * Static demo build (VITE_STATIC_DEMO): there is no server, so every /api call is
 * answered here, in the browser, by the same fake router and helpers the server
 * uses for its "demo" login. Nothing leaves the page; edits last until it is reloaded.
 */
import type { LatencyInfo, SessionInfo } from "../../shared/types"
import { DemoDecoApi } from "../../server/deco/demo.ts"
import { DecoError } from "../../server/deco/common.ts"
import { parseDdnsUpdate, parseDhcpUpdate, parseDmzUpdate, parseIpv6Update, parseLanUpdate, parseMode, parseVlanUpdate, parseWanUpdate } from "../../shared/network.ts"
import { parseAccountEmail, parsePortForward } from "../../shared/portforward.ts"
import { parseParentalInput, parsePause } from "../../shared/parental.ts"
import { parseBandwidthUpdate, parsePriorityUpdate, parseQosMode } from "../../shared/qos.ts"
import { parseAutoUpdateUpdate, parseRebootScheduleUpdate } from "../../shared/maintenance.ts"
import { parseClientMeshUpdate, parseRoomUpdate } from "../../shared/mesh.ts"
import { applyNotifyUpdate, defaultNotify, parseNotifyUpdate, publicNotify } from "../../shared/notify.ts"
import { isVpnType, parseVpnAccountInput, parseVpnClientServerInput, parseVpnClientUpdate, parseVpnServerInput } from "../../shared/vpn.ts"
import { parseChannelUpdate, parseEnable, parseGuestUpdate, parseLedUpdate, parseSecurityUpdate, parseWifiScheduleUpdate } from "../../shared/wifi.ts"
import { RouterMemory, emptyRouter, parseLabel, type MemoryFile, type RouterData } from "../../server/memory.ts"
import { Tracker } from "../../server/events.ts"
import { ApiError } from "./api"

const memoryFile: MemoryFile = (() => {
  const routers: Record<string, RouterData> = {}
  return { router: (key) => (routers[key] ??= emptyRouter()), changed: () => {} }
})()

// ---- Fake Internet latency (the server measures TCP connect time) -------------

const TARGETS = ["1.1.1.1:443", "8.8.8.8:443"]
let latest: LatencyInfo["targets"] = TARGETS.map((host) => ({ host, ms: null }))
let history: LatencyInfo["history"] = []
let lastSample = 0

function fakeLatency(): LatencyInfo {
  const now = Date.now()
  if (now - lastSample > 20_000) {
    lastSample = now
    const base = 9 + Math.sin(now / 600_000) * 2
    latest = TARGETS.map((host, i) => ({ host, ms: Math.round((base + i * 3 + Math.random() * 4) * 10) / 10 }))
    history = [...history.slice(-179), { t: now, ms: Math.min(...latest.map((l) => l.ms!)) }]
  }
  return { targets: latest, history }
}

const router = new DemoDecoApi()
const tracker = new Tracker(fakeLatency)
const memory = new RouterMemory(memoryFile, "demo", 30)
let signedIn = true

// ---- Request handling, mirroring server/index.ts for the demo router ---------

const MAC = /^[0-9A-F]{2}(-[0-9A-F]{2}){5}$/
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

function fail(status: number, key: string, message: string): never {
  throw new ApiError(message, status, key)
}

function mac(v: unknown): string {
  const m = typeof v === "string" ? decodeURIComponent(v).toUpperCase().replace(/:/g, "-") : ""
  return MAC.test(m) ? m : fail(400, "bad_request", "Invalid MAC address")
}

let notify = defaultNotify()
const notifyView = () => publicNotify(notify, { unattended: false, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
const demoChannels = () =>
  (["ntfy", "telegram", "webhook"] as const).filter((c) => notify[c]).map((channel) => ({ channel, ok: true }))

const vpnType = (v: unknown) => (isVpnType(v) ? v : fail(400, "bad_request", "Invalid VPN server"))

const lanIp = (v: unknown): string => (typeof v === "string" && IPV4.test(v) ? v : fail(400, "bad_request", "Invalid MAC or IP address"))

const lanIpOrNull = (v: unknown) => (typeof v === "string" && IPV4.test(v.trim()) ? v.trim() : null)

const overview = async () => memory.relabelEvents(tracker.apply(memory.apply(await router.overview())))

type Body = Record<string, unknown>
type Handler = (params: string[], body: Body) => unknown | Promise<unknown>

const routes: [method: string, pattern: RegExp, handler: Handler][] = [
  ["GET", /^session$/, (): SessionInfo => ({
    authenticated: signedIn,
    host: signedIn ? "demo" : undefined,
    demo: signedIn || undefined,
    defaultHost: "demo",
    allowDemo: true,
    lockHost: false,
    rawConsole: false,
    storage: "memory",
    version: import.meta.env.VITE_APP_VERSION,
  })],
  ["POST", /^login$/, async () => {
    // Any address and password work: there is only the demo router here.
    await router.login()
    signedIn = true
    return { ok: true, host: "demo", demo: true }
  }],
  ["POST", /^logout$/, () => {
    signedIn = false
    return { ok: true }
  }],
  ["GET", /^overview$/, overview],
  ["GET", /^logs$/, () => router.logs()],
  ["POST", /^wifi$/, async (_, b) => {
    await router.updateWifi(b as never)
    return { ok: true }
  }],
  ["POST", /^reboot$/, () => ({ ok: true })],
  ["POST", /^clients\/forget$/, async (_, b) => {
    const macs = Array.isArray(b.macs) ? b.macs.map(mac) : undefined
    const online = new Set((await router.overview()).clients.map((c) => c.mac))
    return { ok: true, forgotten: memory.forget(macs, online) }
  }],
  ["POST", /^clients\/([^/]+)\/rename$/, async ([m], b) => {
    const name = typeof b.name === "string" ? b.name.trim() : ""
    if (!name || name.length > 64) fail(400, "bad_request", "Invalid name")
    await router.renameClient(mac(m), name)
    memory.labelClient(mac(m), { name: null })
    return { ok: true }
  }],
  ["POST", /^clients\/([^/]+)\/block$/, async ([m]) => {
    const known = memory.apply(await router.overview()).clients.find((c) => c.mac === mac(m))
    await router.block({ mac: mac(m), name: known?.routerName ?? known?.name ?? mac(m), clientType: known?.clientType ?? "other" })
    return { ok: true }
  }],
  ["POST", /^clients\/([^/]+)\/unblock$/, async ([m]) => {
    await router.unblock(mac(m))
    return { ok: true }
  }],
  ["PATCH", /^clients\/([^/]+)$/, ([m], b) => {
    const label = parseLabel(b) ?? fail(400, "bad_request", "Invalid name or note")
    memory.labelClient(mac(m), label)
    return { ok: true }
  }],
  ["PATCH", /^nodes\/([^/]+)$/, ([m], b) => {
    const label = parseLabel(b) ?? fail(400, "bad_request", "Invalid name or note")
    memory.labelNode(mac(m), label)
    return { ok: true }
  }],
  ["GET", /^blocked$/, () => router.blocked()],
  ["GET", /^reservations$/, () => router.reservations()],
  ["POST", /^reservations$/, async (_, b) => {
    await router.addReservation({ mac: mac(b.mac), ip: lanIp(b.ip) })
    return { ok: true }
  }],
  ["PUT", /^reservations\/([^/]+)$/, async ([m], b) => {
    await router.modifyReservation(mac(m), lanIp(b.ip))
    return { ok: true }
  }],
  ["DELETE", /^reservations\/([^/]+)$/, async ([m]) => {
    await router.removeReservation(mac(m))
    return { ok: true }
  }],
  ["GET", /^port-forwarding$/, () => router.portForwards()],
  ["PUT", /^(?:port-forwarding\/)?account$/, async (_, b) => {
    const email = b.email === null ? undefined : (parseAccountEmail(b.email) ?? fail(400, "bad_request", "Invalid e-mail address"))
    router.setAccount(email)
    return router.portForwards()
  }],
  ["GET", /^network$/, () => router.network()],
  ...(
    [
      ["wan", parseWanUpdate, (v) => router.setWan(v)],
      ["vlan", parseVlanUpdate, (v) => router.setVlan(v)],
      ["ipv6", parseIpv6Update, (v) => router.setIpv6(v)],
      ["lan", parseLanUpdate, (v) => router.setLan(v)],
      ["dhcp", parseDhcpUpdate, (v) => router.setDhcp(v)],
      ["upnp", (b) => (typeof b.enable === "boolean" ? b.enable : null), (v) => router.setUpnp(v)],
      ["dmz", parseDmzUpdate, (v) => router.setDmz(v)],
      ["ddns", parseDdnsUpdate, (v) => router.setDdns(v)],
      ["mode", parseMode, (v) => router.setMode(v)],
    ] as [string, (b: Body) => unknown, (v: any) => Promise<unknown>][]
  ).map(([part, parse, apply]): [string, RegExp, Handler] => [
    "PUT",
    new RegExp(`^network/${part}$`),
    async (_, b) => {
      const value = parse(b)
      if (value === null) fail(400, "bad_request", "Invalid settings")
      return (await apply(value)) ?? { ok: true }
    },
  ]),
  ["GET", /^wifi\/advanced$/, () => router.wifiAdvanced()],
  ...(
    [
      ["schedule", parseWifiScheduleUpdate, (v) => router.setWifiSchedule(v)],
      ["led", parseLedUpdate, (v) => router.setLed(v)],
      ["roaming", parseEnable, (v) => router.setFastRoaming(v)],
      ["beamforming", parseEnable, (v) => router.setBeamforming(v)],
      ["channel", parseChannelUpdate, (v) => router.setChannel(v)],
      ["security", parseSecurityUpdate, (v) => router.setSecurity(v)],
      ["guest", parseGuestUpdate, (v) => router.setGuest(v)],
    ] as [string, (b: Body) => unknown, (v: any) => Promise<unknown>][]
  ).map(([part, parse, apply]): [string, RegExp, Handler] => [
    "PUT",
    new RegExp(`^wifi/${part}$`),
    async (_, b) => {
      const value = parse(b)
      if (value === null) fail(400, "bad_request", "Invalid settings")
      return (await apply(value)) ?? { ok: true }
    },
  ]),
  ["GET", /^speedtest$/, async () => memory.speedTests(await router.speedTest())],
  ["POST", /^speedtest$/, async () => {
    await router.startSpeedTest()
    return { ok: true }
  }],
  ["PUT", /^nodes\/([^/]+)\/room$/, async ([m], b) => {
    await router.setNodeRoom(mac(m), parseRoomUpdate(b) ?? fail(400, "bad_request", "Invalid room"))
    return { ok: true }
  }],
  ["DELETE", /^nodes\/([^/]+)$/, async ([m]) => {
    await router.removeNode(mac(m))
    return { ok: true }
  }],
  ["GET", /^mesh$/, () => router.mesh()],
  ["PUT", /^mesh\/wired-auto$/, async (_, b) => {
    const enable = parseEnable(b)
    await router.setWiredAutoAdd(enable ?? fail(400, "bad_request", "Invalid setting"))
    return { ok: true }
  }],
  ["GET", /^clients\/([^/]+)\/mesh$/, ([m]) => router.clientMesh(mac(m))],
  ["PUT", /^clients\/([^/]+)\/mesh$/, async ([m], b) => {
    await router.setClientMesh(mac(m), parseClientMeshUpdate(b) ?? fail(400, "bad_request", "Invalid mesh setting"))
    return { ok: true }
  }],
  ["GET", /^notify$/, () => notifyView()],
  ["PUT", /^notify$/, (_, b) => {
    const u = parseNotifyUpdate(b)
    const next = u && applyNotifyUpdate(notify, u)
    if (!next) fail(400, "bad_request", "Invalid alert settings")
    notify = next!
    return notifyView()
  }],
  // Nothing leaves the page in the demo: every configured channel "works".
  ["POST", /^notify\/(test|report)$/, () => ({ results: demoChannels() })],
  ["GET", /^vpn$/, () => router.vpn()],
  ["POST", /^vpn\/servers$/, async (_, b) => {
    await router.saveVpnServer(parseVpnServerInput(b, 253) ?? fail(400, "bad_request", "Invalid VPN server"), true)
    return { ok: true }
  }],
  ["PUT", /^vpn\/servers\/([a-z]+)\/enable$/, async ([t], b) => {
    await router.setVpnServerEnabled(vpnType(t), parseEnable(b) ?? fail(400, "bad_request", "Invalid setting"))
    return { ok: true }
  }],
  ["POST", /^vpn\/servers\/([a-z]+)\/accounts$/, async ([t], b) => {
    const type = vpnType(t)
    await router.addVpnAccount(type, parseVpnAccountInput(b, type !== "wireguardvpn") ?? fail(400, "bad_request", "Invalid account"))
    return { ok: true }
  }],
  ["PUT", /^vpn\/servers\/([a-z]+)\/accounts\/([^/]+)$/, async ([t, id], b) => {
    await router.modifyVpnAccount(vpnType(t), decodeURIComponent(id), parseVpnAccountInput(b, false) ?? fail(400, "bad_request", "Invalid account"))
    return { ok: true }
  }],
  ["DELETE", /^vpn\/servers\/([a-z]+)\/accounts\/([^/]+)$/, async ([t, id]) => {
    await router.removeVpnAccount(vpnType(t), decodeURIComponent(id))
    return { ok: true }
  }],
  ["DELETE", /^vpn\/servers\/([a-z]+)\/connections\/([^/]+)$/, async ([t, id]) => {
    await router.disconnectVpn(vpnType(t), decodeURIComponent(id))
    return { ok: true }
  }],
  ["GET", /^vpn\/servers\/([a-z]+)\/config(?:\?account=([^&]+))?$/, ([t, id]) => router.vpnConfig(vpnType(t), id ? decodeURIComponent(id) : undefined)],
  ["PUT", /^vpn\/servers\/([a-z]+)$/, async ([t], b) => {
    const u = parseVpnServerInput(b, 253)
    if (!u || u.type !== vpnType(t)) fail(400, "bad_request", "Invalid VPN server")
    await router.saveVpnServer(u!, false)
    return { ok: true }
  }],
  ["DELETE", /^vpn\/servers\/([a-z]+)$/, async ([t]) => {
    await router.removeVpnServer(vpnType(t))
    return { ok: true }
  }],
  ["POST", /^vpn\/client\/servers$/, async (_, b) => {
    await router.saveVpnClientServer(parseVpnClientServerInput(b, false) ?? fail(400, "bad_request", "Invalid VPN"))
    return { ok: true }
  }],
  ["PUT", /^vpn\/client\/servers\/([^/]+)$/, async ([id], b) => {
    await router.saveVpnClientServer(parseVpnClientServerInput(b, true) ?? fail(400, "bad_request", "Invalid VPN"), decodeURIComponent(id))
    return { ok: true }
  }],
  ["DELETE", /^vpn\/client\/servers\/([^/]+)$/, async ([id]) => {
    await router.removeVpnClientServer(decodeURIComponent(id))
    return { ok: true }
  }],
  ["PUT", /^vpn\/client$/, async (_, b) => {
    await router.setVpnClient(parseVpnClientUpdate(b) ?? fail(400, "bad_request", "Invalid VPN setting"))
    return { ok: true }
  }],
  ["GET", /^maintenance$/, () => router.maintenance()],
  ["PUT", /^maintenance\/reboot$/, async (_, b) => {
    await router.setRebootSchedule(parseRebootScheduleUpdate(b) ?? fail(400, "bad_request", "Invalid reboot schedule"))
    return { ok: true }
  }],
  ["PUT", /^maintenance\/auto-update$/, async (_, b) => {
    await router.setAutoUpdate(parseAutoUpdateUpdate(b) ?? fail(400, "bad_request", "Invalid update window"))
    return { ok: true }
  }],
  ["GET", /^parental$/, () => router.parental()],
  ["POST", /^parental$/, async (_, b) => {
    await router.addProfile(parseParentalInput(b) ?? fail(400, "bad_request", "Invalid profile"))
    return { ok: true }
  }],
  ["PUT", /^parental\/([^/]+)\/pause$/, async ([id], b) => {
    const paused = parsePause(b)
    await router.pauseProfile(decodeURIComponent(id), paused ?? fail(400, "bad_request", "Invalid profile"))
    return { ok: true }
  }],
  ["PUT", /^parental\/([^/]+)$/, async ([id], b) => {
    await router.modifyProfile(decodeURIComponent(id), parseParentalInput(b) ?? fail(400, "bad_request", "Invalid profile"))
    return { ok: true }
  }],
  ["DELETE", /^parental\/([^/]+)$/, async ([id]) => {
    await router.removeProfile(decodeURIComponent(id))
    return { ok: true }
  }],
  ["GET", /^qos$/, () => router.qos()],
  ["PUT", /^qos\/mode$/, async (_, b) => {
    await router.setQosMode(parseQosMode(b) ?? fail(400, "bad_request", "Invalid QoS mode"))
    return { ok: true }
  }],
  ["PUT", /^qos\/bandwidth$/, async (_, b) => {
    await router.setBandwidth(parseBandwidthUpdate(b) ?? fail(400, "bad_request", "Invalid bandwidth"))
    return { ok: true }
  }],
  ["PUT", /^clients\/([^/]+)\/priority$/, async ([m], b) => {
    await router.setPriority(mac(m), (parsePriorityUpdate(b) ?? fail(400, "bad_request", "Invalid priority")).duration)
    return { ok: true }
  }],
  ["POST", /^port-forwarding$/, async (_, b) => {
    await router.addPortForward(parsePortForward(b, lanIpOrNull) ?? fail(400, "bad_request", "Invalid port forwarding rule"))
    return { ok: true }
  }],
  ["PUT", /^port-forwarding\/([^/]+)$/, async ([id], b) => {
    await router.modifyPortForward(decodeURIComponent(id), parsePortForward(b, lanIpOrNull) ?? fail(400, "bad_request", "Invalid port forwarding rule"))
    return { ok: true }
  }],
  ["DELETE", /^port-forwarding\/([^/]+)$/, async ([id]) => {
    await router.removePortForward(decodeURIComponent(id))
    return { ok: true }
  }],
  ["DELETE", /^events$/, () => {
    tracker.clearEvents()
    return { ok: true }
  }],
  ["GET", /^time$/, () => router.time()],
  ["POST", /^time$/, async (_, b) => {
    if (typeof b.continent !== "string" || typeof b.region !== "string") fail(400, "bad_request", "Invalid time zone")
    await router.setTime(b.continent, b.region)
    return { ok: true }
  }],
  ["GET", /^firmware$/, () => router.firmwareJob()],
  ["POST", /^firmware\/check$/, async () => ({ nodes: await router.firmwareCheck() })],
  ["POST", /^firmware\/upgrade$/, async () => {
    await router.firmwareStart()
    return { ok: true }
  }],
  ["POST", /^raw$/, () => fail(403, "raw_disabled", "The API console is disabled")],
]

const PUBLIC = new Set(["session", "login", "logout"])

export async function demoHttp<T>(path: string, method: string, json: unknown): Promise<T> {
  const p = path.replace(/^\/api\//, "")
  const body = json && typeof json === "object" && !Array.isArray(json) ? (json as Body) : {}
  // A short pause, so loading states look like they do against a real router.
  await new Promise((r) => setTimeout(r, 60 + Math.random() * 120))
  if (!signedIn && !PUBLIC.has(p)) fail(401, "unauthenticated", "Not signed in")
  for (const [m, re, handler] of routes) {
    const match = m === method && re.exec(p)
    if (!match) continue
    try {
      // Hand out copies, like JSON over the wire would.
      return structuredClone(await handler(match.slice(1), body)) as T
    } catch (err) {
      if (err instanceof DecoError) throw new ApiError(err.message, err.status, err.key, err.params)
      throw err
    }
  }
  return fail(404, "not_found", "Not found")
}
