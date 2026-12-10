import { useSyncExternalStore } from "react"
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  BlockedClient,
  DdnsUpdate,
  DhcpUpdate,
  FirmwareJob,
  FirmwareNode,
  Ipv6Update,
  LabelUpdate,
  LanUpdate,
  LogsResponse,
  ModeChange,
  NetworkSettings,
  Overview,
  PortForwardInput,
  PortForwardState,
  Reservation,
  SessionInfo,
  TimeSettings,
  VlanUpdate,
  WanUpdate,
  ChannelChange,
  ChannelUpdate,
  GuestUpdate,
  LedUpdate,
  SecurityUpdate,
  WifiAdvancedSettings,
  WifiScheduleUpdate,
  WifiUpdate,
  BandwidthUpdate,
  QosMode,
  QosSettings,
  SpeedTestState,
  ParentalInput,
  ParentalState,
  AutoUpdateUpdate,
  MaintenanceSettings,
  RebootScheduleUpdate,
  ClientMesh,
  ClientMeshUpdate,
  MeshSettings,
  RoomUpdate,
  NotifyResult,
  NotifySettings,
  NotifyUpdate,
  VpnAccountInput,
  VpnClientServerInput,
  VpnClientUpdate,
  VpnServerInput,
  VpnState,
  VpnType,
} from "../../shared/types"

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** stable error id from the server, used to translate the message */
    public key?: string,
    public params?: Record<string, string | number>,
  ) {
    super(message)
  }
}

async function http<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const hasBody = init?.json !== undefined
  const method = init?.method ?? (hasBody ? "POST" : "GET")
  // Static demo build: no server, the fake router runs in the page (removed from the normal build).
  if (import.meta.env.VITE_STATIC_DEMO) return (await import("./demo-api")).demoHttp<T>(path, method, init?.json)
  const mutation = method !== "GET" && method !== "HEAD"
  let res: Response
  try {
    res = await fetch(path, {
      method,
      // Mutations always go out as JSON: the server rejects anything else (CSRF guard).
      headers: mutation ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(init.json) : mutation ? "{}" : undefined,
      credentials: "same-origin",
    })
  } catch {
    throw new ApiError("Network error", 0, "network")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? `HTTP ${res.status}`, res.status, data.key, data.params)
  return data as T
}

export const api = {
  session: () => http<SessionInfo>("/api/session"),
  login: (host: string, password: string) => http<{ ok: true }>("/api/login", { json: { host, password } }),
  logout: () => http("/api/logout", { method: "POST" }),
  overview: () => http<Overview>("/api/overview"),
  logs: () => http<LogsResponse>("/api/logs"),
  wifi: (u: WifiUpdate) => http("/api/wifi", { json: u }),
  reboot: (macs?: string[]) => http("/api/reboot", { json: { macs } }),
  raw: (path: string, payload: unknown) => http<{ result: unknown }>("/api/raw", { json: { path, payload } }),
  labelClient: (mac: string, u: LabelUpdate) => http(`/api/clients/${encodeURIComponent(mac)}`, { method: "PATCH", json: u }),
  labelNode: (mac: string, u: LabelUpdate) => http(`/api/nodes/${encodeURIComponent(mac)}`, { method: "PATCH", json: u }),
  /** omit macs to forget every offline client */
  forgetClients: (macs?: string[]) => http<{ forgotten: number }>("/api/clients/forget", { json: { macs } }),
  clearEvents: () => http("/api/events", { method: "DELETE" }),
  time: () => http<TimeSettings>("/api/time"),
  setTime: (continent: string, region: string) => http("/api/time", { json: { continent, region } }),
  firmwareJob: () => http<FirmwareJob>("/api/firmware"),
  firmwareCheck: () => http<{ nodes: FirmwareNode[] }>("/api/firmware/check", { method: "POST" }),
  firmwareUpgrade: () => http("/api/firmware/upgrade", { method: "POST" }),
  /** writes the name on the Deco itself */
  renameClient: (mac: string, name: string) => http(`/api/clients/${encodeURIComponent(mac)}/rename`, { json: { name } }),
  blocked: () => http<BlockedClient[]>("/api/blocked"),
  block: (mac: string) => http(`/api/clients/${encodeURIComponent(mac)}/block`, { method: "POST" }),
  unblock: (mac: string) => http(`/api/clients/${encodeURIComponent(mac)}/unblock`, { method: "POST" }),
  reservations: () => http<Reservation[]>("/api/reservations"),
  addReservation: (r: Reservation) => http("/api/reservations", { json: r }),
  modifyReservation: (mac: string, ip: string) => http(`/api/reservations/${encodeURIComponent(mac)}`, { method: "PUT", json: { ip } }),
  removeReservation: (mac: string) => http(`/api/reservations/${encodeURIComponent(mac)}`, { method: "DELETE" }),
  portForwards: () => http<PortForwardState>("/api/port-forwarding"),
  /** checks the TP-Link account e-mail with the router and keeps it; null forgets it */
  setPortForwardAccount: (email: string | null) => http<PortForwardState>("/api/port-forwarding/account", { method: "PUT", json: { email } }),
  addPortForward: (r: PortForwardInput) => http("/api/port-forwarding", { json: r }),
  modifyPortForward: (id: string, r: PortForwardInput) => http(`/api/port-forwarding/${encodeURIComponent(id)}`, { method: "PUT", json: r }),
  removePortForward: (id: string) => http(`/api/port-forwarding/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** checks the TP-Link account e-mail with the router's local app channel and keeps it; null forgets it */
  setAccount: (email: string | null) => http("/api/account", { method: "PUT", json: { email } }),
  network: () => http<NetworkSettings>("/api/network"),
  setWan: (u: WanUpdate) => http("/api/network/wan", { method: "PUT", json: u }),
  setVlan: (u: VlanUpdate) => http("/api/network/vlan", { method: "PUT", json: u }),
  setIpv6: (u: Ipv6Update) => http("/api/network/ipv6", { method: "PUT", json: u }),
  setLan: (u: LanUpdate) => http("/api/network/lan", { method: "PUT", json: u }),
  setDhcp: (u: DhcpUpdate) => http("/api/network/dhcp", { method: "PUT", json: u }),
  setUpnp: (enable: boolean) => http("/api/network/upnp", { method: "PUT", json: { enable } }),
  setDmz: (u: { enable: boolean; ip?: string }) => http("/api/network/dmz", { method: "PUT", json: u }),
  setDdns: (u: DdnsUpdate) => http("/api/network/ddns", { method: "PUT", json: u }),
  setMode: (mode: string) => http<ModeChange>("/api/network/mode", { method: "PUT", json: { mode } }),
  wifiAdvanced: () => http<WifiAdvancedSettings>("/api/wifi/advanced"),
  setWifiSchedule: (u: WifiScheduleUpdate) => http("/api/wifi/schedule", { method: "PUT", json: u }),
  setLed: (u: LedUpdate) => http("/api/wifi/led", { method: "PUT", json: u }),
  setFastRoaming: (enable: boolean) => http("/api/wifi/roaming", { method: "PUT", json: { enable } }),
  setBeamforming: (enable: boolean) => http("/api/wifi/beamforming", { method: "PUT", json: { enable } }),
  setChannel: (u: ChannelUpdate) => http<ChannelChange>("/api/wifi/channel", { method: "PUT", json: u }),
  setSecurity: (u: SecurityUpdate) => http("/api/wifi/security", { method: "PUT", json: u }),
  setGuest: (u: GuestUpdate) => http("/api/wifi/guest", { method: "PUT", json: u }),
  speedTest: () => http<SpeedTestState>("/api/speedtest"),
  startSpeedTest: () => http("/api/speedtest", { method: "POST" }),
  qos: () => http<QosSettings>("/api/qos"),
  setQosMode: (mode: QosMode) => http("/api/qos/mode", { method: "PUT", json: { mode } }),
  setBandwidth: (u: BandwidthUpdate) => http("/api/qos/bandwidth", { method: "PUT", json: u }),
  parental: () => http<ParentalState>("/api/parental"),
  addProfile: (u: ParentalInput) => http("/api/parental", { json: u }),
  modifyProfile: ({ id, u }: { id: string; u: ParentalInput }) => http(`/api/parental/${encodeURIComponent(id)}`, { method: "PUT", json: u }),
  pauseProfile: ({ id, paused }: { id: string; paused: boolean }) => http(`/api/parental/${encodeURIComponent(id)}/pause`, { method: "PUT", json: { paused } }),
  removeProfile: (id: string) => http(`/api/parental/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** seconds of high priority, -1 = always, 0 = off */
  setPriority: ({ mac, duration }: { mac: string; duration: number }) =>
    http(`/api/clients/${encodeURIComponent(mac)}/priority`, { method: "PUT", json: { duration } }),
  maintenance: () => http<MaintenanceSettings>("/api/maintenance"),
  setRebootSchedule: (u: RebootScheduleUpdate) => http("/api/maintenance/reboot", { method: "PUT", json: u }),
  setAutoUpdate: (u: AutoUpdateUpdate) => http("/api/maintenance/auto-update", { method: "PUT", json: u }),
  setNodeRoom: ({ mac, u }: { mac: string; u: RoomUpdate }) => http(`/api/nodes/${encodeURIComponent(mac)}/room`, { method: "PUT", json: u }),
  removeNode: (mac: string) => http(`/api/nodes/${encodeURIComponent(mac)}`, { method: "DELETE" }),
  mesh: () => http<MeshSettings>("/api/mesh"),
  setWiredAutoAdd: (enable: boolean) => http("/api/mesh/wired-auto", { method: "PUT", json: { enable } }),
  clientMesh: (mac: string) => http<ClientMesh>(`/api/clients/${encodeURIComponent(mac)}/mesh`),
  setClientMesh: ({ mac, u }: { mac: string; u: ClientMeshUpdate }) => http(`/api/clients/${encodeURIComponent(mac)}/mesh`, { method: "PUT", json: u }),
  vpn: () => http<VpnState>("/api/vpn"),
  addVpnServer: (u: VpnServerInput) => http("/api/vpn/servers", { json: u }),
  modifyVpnServer: (u: VpnServerInput) => http(`/api/vpn/servers/${u.type}`, { method: "PUT", json: u }),
  setVpnServerEnabled: ({ type, enable }: { type: VpnType; enable: boolean }) => http(`/api/vpn/servers/${type}/enable`, { method: "PUT", json: { enable } }),
  removeVpnServer: (type: VpnType) => http(`/api/vpn/servers/${type}`, { method: "DELETE" }),
  addVpnAccount: ({ type, u }: { type: VpnType; u: VpnAccountInput }) => http(`/api/vpn/servers/${type}/accounts`, { json: u }),
  modifyVpnAccount: ({ type, id, u }: { type: VpnType; id: string; u: VpnAccountInput }) =>
    http(`/api/vpn/servers/${type}/accounts/${encodeURIComponent(id)}`, { method: "PUT", json: u }),
  removeVpnAccount: ({ type, id }: { type: VpnType; id: string }) => http(`/api/vpn/servers/${type}/accounts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  disconnectVpn: ({ type, id }: { type: VpnType; id: string }) => http(`/api/vpn/servers/${type}/connections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  vpnConfig: ({ type, accountId }: { type: VpnType; accountId?: string }) =>
    http<{ filename: string; text: string }>(`/api/vpn/servers/${type}/config${accountId ? `?account=${encodeURIComponent(accountId)}` : ""}`),
  addVpnClientServer: (u: VpnClientServerInput) => http("/api/vpn/client/servers", { json: u }),
  modifyVpnClientServer: ({ id, u }: { id: string; u: VpnClientServerInput }) => http(`/api/vpn/client/servers/${encodeURIComponent(id)}`, { method: "PUT", json: u }),
  removeVpnClientServer: (id: string) => http(`/api/vpn/client/servers/${encodeURIComponent(id)}`, { method: "DELETE" }),
  setVpnClient: (u: VpnClientUpdate) => http("/api/vpn/client", { method: "PUT", json: u }),
  notify: () => http<NotifySettings>("/api/notify"),
  setNotify: (u: NotifyUpdate) => http<NotifySettings>("/api/notify", { method: "PUT", json: u }),
  testNotify: () => http<{ results: NotifyResult[] }>("/api/notify/test", { method: "POST" }),
  sendReport: () => http<{ results: NotifyResult[] }>("/api/notify/report", { method: "POST" }),
}

// ---- Rolling history of totals, kept for the whole browser session --------

export interface Sample {
  t: number
  down: number
  up: number
  cpu?: number
  mem?: number
  clients: number
}

const MAX_SAMPLES = 360
let samples: Sample[] = []
const listeners = new Set<() => void>()

function pushSample(o: Overview) {
  if (samples.length && samples[samples.length - 1].t === o.fetchedAt) return
  const online = o.clients.filter((c) => c.online)
  samples = [
    ...samples.slice(-(MAX_SAMPLES - 1)),
    {
      t: o.fetchedAt,
      down: online.reduce((s, c) => s + c.downSpeed, 0),
      up: online.reduce((s, c) => s + c.upSpeed, 0),
      cpu: o.performance?.cpu,
      mem: o.performance?.mem,
      clients: online.length,
    },
  ]
  listeners.forEach((l) => l())
}

export function resetHistory() {
  samples = []
  listeners.forEach((l) => l())
}

export function useHistory() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => samples,
  )
}

// ---- Settings (per browser) -------------------------------------------------

const REFRESH_CHOICES = [3000, 5000, 10000, 30000]

export function getRefreshMs() {
  try {
    const v = Number(localStorage.getItem("refreshMs"))
    return REFRESH_CHOICES.includes(v) ? v : 5000
  } catch {
    return 5000
  }
}

// ---- Hooks --------------------------------------------------------------------

const noRetryOnAuth = (count: number, err: unknown) => !(err instanceof ApiError && (err.status === 401 || err.status === 429)) && count < 2

export function useSession() {
  return useQuery({ queryKey: ["session"], queryFn: api.session, staleTime: 30_000 })
}

const fetchOverview = async () => {
  const o = await api.overview()
  pushSample(o)
  return o
}

/** Asks for the overview alongside the session check instead of after it (a 401 here is simply ignored). */
export function prefetchOverview(qc: QueryClient) {
  void qc.prefetchQuery({ queryKey: ["overview"], queryFn: fetchOverview, retry: false })
}

export function useOverview() {
  return useQuery({
    queryKey: ["overview"],
    queryFn: fetchOverview,
    refetchInterval: getRefreshMs(),
    refetchIntervalInBackground: false,
    retry: noRetryOnAuth,
  })
}

/** Router system log: built on demand by the Deco, so only fetched when asked for. */
export function useLogs(enabled: boolean) {
  return useQuery({ queryKey: ["logs"], queryFn: api.logs, enabled, staleTime: 60_000, retry: noRetryOnAuth })
}

/** Runs a mutation and refreshes the overview afterwards. */
export function useOverviewMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ["overview"] }) })
}

export function useTime(enabled = true) {
  return useQuery({ queryKey: ["time"], queryFn: api.time, enabled, refetchInterval: 30_000, retry: noRetryOnAuth })
}

/** Polls quickly while an update is running, slowly otherwise. */
export function useFirmwareJob() {
  return useQuery({
    queryKey: ["firmware"],
    queryFn: api.firmwareJob,
    refetchInterval: (q) => (q.state.data?.phase === "downloading" || q.state.data?.phase === "upgrading" ? 2000 : 30_000),
    retry: noRetryOnAuth,
  })
}

export function useWifiMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.wifi,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["overview"] }),
  })
}

/** Clients on the router's block list. */
export function useBlocked() {
  return useQuery({ queryKey: ["blocked"], queryFn: api.blocked, staleTime: 30_000, retry: noRetryOnAuth })
}

/** DHCP address reservations. */
export function useReservations() {
  return useQuery({ queryKey: ["reservations"], queryFn: api.reservations, staleTime: 30_000, retry: noRetryOnAuth })
}

/**
 * Port forwarding rules. Each read opens the router's local app channel (a second or two),
 * and a failed login there must not be repeated, so this never retries on its own.
 */
export function usePortForwards() {
  return useQuery({ queryKey: ["port-forwarding"], queryFn: api.portForwards, staleTime: 60_000, retry: false, refetchOnWindowFocus: false })
}

/**
 * WAN, LAN, DHCP, IPv6, UPnP, DMZ, DDNS and operation mode. Read in one go over the local app
 * channel; never retried on its own (a rejected account must not be tried again). Polls while a
 * DDNS name is still being registered.
 */
export function useNetwork() {
  return useQuery({
    queryKey: ["network"],
    queryFn: api.network,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => ((q.state.data?.ddns?.enable && q.state.data.ddns.status === "connecting") || Date.now() < settleUntil ? 3000 : false),
  })
}

/** Wi-Fi schedule and LEDs: like the network settings, one read over the local app channel, never retried on its own. */
export function useWifiAdvanced() {
  return useQuery({
    queryKey: ["wifi-advanced"],
    queryFn: api.wifiAdvanced,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: () => (Date.now() < settleUntil ? 3000 : false),
  })
}

/**
 * The router's speed test. Read once over the local app channel (never retried on its own), then
 * every three seconds while a test runs, like the Deco app.
 */
export function useSpeedTest() {
  return useQuery({
    queryKey: ["speedtest"],
    queryFn: api.speedTest,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (q.state.data?.running ? 3000 : false),
  })
}

/** QoS mode and Internet plan bandwidth: one read over the local app channel, never retried on its own. */
export function useQos() {
  return useQuery({
    queryKey: ["qos"],
    queryFn: api.qos,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: () => (Date.now() < settleUntil ? 3000 : false),
  })
}

/** Mesh options of the whole network (wired auto-add): one read over the local app channel. */
export function useMesh() {
  return useQuery({ queryKey: ["mesh"], queryFn: api.mesh, staleTime: 60_000, retry: false, refetchOnWindowFocus: false, refetchInterval: () => (Date.now() < settleUntil ? 3000 : false) })
}

/** One client's mesh settings, read when its detail panel opens. */
export function useClientMesh(mac: string | null) {
  return useQuery({
    queryKey: ["client-mesh", mac],
    queryFn: () => api.clientMesh(mac!),
    enabled: !!mac,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

/** The Deco's VPN server and client: one read over the local app channel, never retried on its own. */
export function useVpn() {
  return useQuery({ queryKey: ["vpn"], queryFn: api.vpn, staleTime: 30_000, retry: false, refetchOnWindowFocus: false, refetchInterval: () => (Date.now() < settleUntil ? 3000 : false) })
}

/** Alert channels and the weekly report (kept by the dashboard server, not the router). */
export function useNotify() {
  return useQuery({ queryKey: ["notify"], queryFn: api.notify, staleTime: 60_000, refetchOnWindowFocus: false })
}

/** Reboot schedule and automatic updates: one read over the local app channel, never retried on its own. */
export function useMaintenance() {
  return useQuery({
    queryKey: ["maintenance"],
    queryFn: api.maintenance,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: () => (Date.now() < settleUntil ? 3000 : false),
  })
}

/** Parental-control profiles: one read over the local app channel, never retried on its own. Refreshed every minute for the online time. */
export function useParental() {
  return useQuery({
    queryKey: ["parental"],
    queryFn: api.parental,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (Date.now() < settleUntil ? 3000 : q.state.data?.status === "ready" ? 60_000 : false),
  })
}

/**
 * The Deco can take a few seconds to apply a change, so the read right after it may still show the
 * old value. Until this time the network settings are read again every few seconds.
 */
let settleUntil = 0
const SETTLE_MS = 15_000

/**
 * Runs a mutation that changes the router, then refreshes the given lists and the overview. By
 * default the mutation only counts as done once they have been read again, so a dialog that closes
 * on success shows the new values straight away. Pass wait: false when the router is about to
 * restart (nothing to read for a while).
 */
export function useRouterMutation<A, R>(fn: (a: A) => Promise<R>, keys: string[], { wait = true }: { wait?: boolean } = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      settleUntil = Date.now() + SETTLE_MS
      const refetch = Promise.all([...keys, "overview"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      return wait ? refetch : undefined
    },
  })
}
