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
  /** the router's own name, set only when the dashboard shows a custom one */
  routerName?: string
  /** free-text note kept by the dashboard */
  note?: string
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
  /** the router's own name, set only when the dashboard shows a custom one */
  routerName?: string
  /** free-text note kept by the dashboard */
  note?: string
  /** when an offline client the dashboard remembers was last online (ms since epoch) */
  lastSeen?: number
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

/** The Deco's separate network for smart-home devices (2.4 GHz, optionally 5 GHz). */
export interface IotNetwork {
  enable: boolean
  ssid: string
  password: string
  enable2g: boolean
  enable5g: boolean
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
  /** null when the router has no IoT network */
  iot?: IotNetwork | null
}

export interface WifiUpdate {
  network: "host" | "guest" | "iot"
  /** omit to apply to every band (SSID/password are shared across bands on Deco); not used for "iot" */
  bands?: BandKey[]
  enable?: boolean
  ssid?: string
  password?: string
  hidden?: boolean
  /** IoT network only: also broadcast on 5 GHz */
  enable5g?: boolean
}

/** A client on the router's block list (it cannot join the network). */
export interface BlockedClient {
  mac: string
  name: string
  clientType: string
}

/** DHCP address reservation: the router always gives this MAC the same IP. */
export interface Reservation {
  mac: string
  ip: string
}

/** Dashboard-side edits to a client or Deco; null clears the value. */
export interface LabelUpdate {
  name?: string | null
  note?: string | null
}

export interface TimeSettings {
  /** e.g. "Europe" */
  continent: string
  /** e.g. "Lisbon" */
  region: string
  /** standard UTC offset in minutes */
  offset: number
  /** router clock, as the router formats it */
  time: string
  date: string
}

export interface FirmwareNode {
  mac: string
  name: string
  current: string
  newVersion?: string
  needUpgrade: boolean
}

export type FirmwarePhase = "idle" | "downloading" | "upgrading" | "done" | "error"

/** Online firmware update, driven by the dashboard server so it survives closing the tab. */
export interface FirmwareJob {
  phase: FirmwarePhase
  /** download progress, 0–100 */
  progress: number
  startedAt?: number
  /** when the Decos should be back after installing and rebooting (ms since epoch) */
  readyAt?: number
  error?: string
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
  /** where custom names, notes and remembered clients are kept */
  storage?: "file" | "memory"
}

export type PortProtocol = "ALL" | "TCP" | "UDP"

/** A port forwarding (virtual server) rule: traffic from the Internet to a port goes to a device on the LAN. */
export interface PortForward {
  id: string
  name: string
  protocol: PortProtocol
  /** a port ("8080") or a range ("8000-8010") */
  externalPort: string
  internalIp: string
  /** a port or a range, like externalPort */
  internalPort: string
}

export type PortForwardInput = Omit<PortForward, "id">

export interface PortForwardState {
  /**
   * The router only manages port forwarding over its local app channel, which logs in with
   * the TP-Link account: "needs_account" until the dashboard knows that account's e-mail.
   */
  status: "ready" | "needs_account"
  /** the TP-Link account e-mail in use */
  account?: string
  rules: PortForward[]
  /** how many rules the router holds */
  max: number
}
