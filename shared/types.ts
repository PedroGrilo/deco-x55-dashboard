// Types shared between the Node server and the React dashboard.

export type BandKey = "band2_4" | "band5_1" | "band5_2" | "band6"

export interface DecoNode {
  mac: string
  ip: string
  model: string
  name: string
  role: "master" | "slave"
  online: boolean
  internetOnline: boolean
  hardwareVersion: string
  firmwareVersion: string
  /** e.g. { band2_4: "good", band5: "fair" } for satellites */
  signal: Record<string, string>
  /** how a satellite reaches the mesh, e.g. ["band5", "wired"] */
  backhaul: string[]
  parentMac?: string
  clientCount: number
  /** set when the router reports a newer firmware for this node */
  newVersion?: string
  /** bytes per second, summed over the clients attached to this node */
  downSpeed?: number
  upSpeed?: number
}

export interface Client {
  mac: string
  name: string
  ip: string
  online: boolean
  /** band2_4 | band5 | band6 | wired */
  connectionType: string
  /** main | guest | iot */
  network: string
  clientType: string
  wired: boolean
  /** bytes per second */
  upSpeed: number
  downSpeed: number
  nodeMac?: string
  /** estimated bytes transferred since the dashboard server started watching */
  usageDown?: number
  usageUp?: number
}

export interface WanInfo {
  connected: boolean
  dialType: string
  ip: string
  mask: string
  gateway: string
  dns1: string
  dns2: string
  mac: string
  lanIp: string
  lanMask: string
  lanMac: string
}

export interface Performance {
  /** 0..1 */
  cpu: number
  /** 0..1 */
  mem: number
}

export interface WifiNetwork {
  enable: boolean
  ssid: string
  password: string
  hidden?: boolean
  channel?: number
  channelWidth?: string
  mode?: string
}

export interface WifiBand {
  band: BandKey
  host: WifiNetwork
  guest?: WifiNetwork
  backhaulChannel?: number
}

export type NetEventType = "client_join" | "client_leave" | "node_up" | "node_down" | "wan_up" | "wan_down"

/** Derived by the dashboard server from consecutive polls (the Deco has no event API). */
export interface NetEvent {
  id: number
  t: number
  type: NetEventType
  name: string
  mac?: string
  detail?: string
}

export interface LatencyInfo {
  /** latest TCP connect time per target, in ms (null = unreachable) */
  targets: { host: string; ms: number | null }[]
  history: { t: number; ms: number | null }[]
}

export interface LogEntry {
  time: string
  level: string
  type: string
  content: string
}

export interface LogsResponse {
  entries: LogEntry[]
  total: number
}

export interface Overview {
  host: string
  demo: boolean
  fetchedAt: number
  /** when the server started tracking usage/events for this router */
  trackingSince?: number
  events?: NetEvent[]
  latency?: LatencyInfo | null
  nodes: DecoNode[]
  clients: Client[]
  wan: WanInfo | null
  performance: Performance | null
  wifi: WifiBand[]
}

export interface WifiUpdate {
  network: "host" | "guest"
  /** omit to apply to every band (SSID/password are shared across bands on Deco) */
  bands?: BandKey[]
  enable?: boolean
  ssid?: string
  password?: string
  hidden?: boolean
}

export interface SessionInfo {
  authenticated: boolean
  host?: string
  demo?: boolean
  defaultHost: string
  allowDemo: boolean
  /** the router address is fixed by the server (LOCK_HOST) */
  lockHost: boolean
  /** the raw API console is enabled (ALLOW_RAW) */
  rawConsole: boolean
}
