import type { BlockedClient, FirmwareJob, FirmwareNode, LogsResponse, Overview, PortForwardInput, PortForwardState, Reservation, TimeSettings, WifiUpdate } from "../../shared/types.ts"

// Shared by the real router, the demo router and the static (browser-only) demo build: no Node imports here.

/** `key` is a stable id the dashboard translates; `message` is the English fallback. */
export class DecoError extends Error {
  constructor(
    public key: string,
    message: string,
    public status = 502,
    public code?: number,
    public params: Record<string, string | number> = {},
  ) {
    super(message)
  }
}

export interface DecoApi {
  readonly host: string
  readonly demo: boolean
  login(): Promise<void>
  overview(): Promise<Overview>
  updateWifi(update: WifiUpdate): Promise<void>
  reboot(macs?: string[]): Promise<void>
  logs(): Promise<LogsResponse>
  time(): Promise<TimeSettings>
  setTime(continent: string, region: string): Promise<void>
  /** asks the router to look for new firmware for every Deco */
  firmwareCheck(): Promise<FirmwareNode[]>
  /** starts downloading and installing the available firmware; follow it with firmwareJob() */
  firmwareStart(): Promise<void>
  firmwareJob(): FirmwareJob
  /** writes the name on the router itself (the Deco app shows it too); the client must be online */
  renameClient(mac: string, name: string): Promise<void>
  blocked(): Promise<BlockedClient[]>
  block(client: BlockedClient): Promise<void>
  unblock(mac: string): Promise<void>
  reservations(): Promise<Reservation[]>
  addReservation(r: Reservation): Promise<void>
  /** gives an existing reservation a new IP */
  modifyReservation(mac: string, ip: string): Promise<void>
  removeReservation(mac: string): Promise<void>
  /** the TP-Link account e-mail the router's local app channel logs in with (needed for port forwarding) */
  setAccount(email: string | undefined): void
  portForwards(): Promise<PortForwardState>
  addPortForward(rule: PortForwardInput): Promise<void>
  modifyPortForward(id: string, rule: PortForwardInput): Promise<void>
  removePortForward(id: string): Promise<void>
  raw(path: string, payload: unknown): Promise<unknown>
  logout(): Promise<void>
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
