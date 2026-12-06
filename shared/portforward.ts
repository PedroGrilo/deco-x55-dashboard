import type { PortForwardInput, PortProtocol } from "./types.ts"

// No Node imports: used by the server, the static demo and the dashboard's form.

const PROTOCOLS: PortProtocol[] = ["ALL", "TCP", "UDP"]
const CONTROL = /[\u0000-\u001f\u007f]/

/** "8080" or "8000-8010" (ascending, 1–65535); returns the normalised text or null. */
export function parsePortSpec(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null
  const m = /^\s*(\d{1,5})\s*(?:-\s*(\d{1,5})\s*)?$/.exec(String(v))
  if (!m) return null
  const a = Number(m[1])
  const b = m[2] === undefined ? a : Number(m[2])
  if (a < 1 || b > 65535 || b < a) return null
  return a === b ? String(a) : `${a}-${b}`
}

const span = (spec: string) => {
  const [a, b = a] = spec.split("-").map(Number)
  return b - a
}

/**
 * Validates a rule from a request body. `ip` checks the internal address (the server also
 * insists on a private LAN address). Returns null when anything is malformed.
 */
export function parsePortForward(body: Record<string, unknown>, ip: (v: unknown) => string | null): PortForwardInput | null {
  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (!name || [...name].length > 32 || CONTROL.test(name)) return null
  const protocol = typeof body.protocol === "string" ? (body.protocol.toUpperCase() as PortProtocol) : "ALL"
  if (!PROTOCOLS.includes(protocol)) return null
  const externalPort = parsePortSpec(body.externalPort)
  const internalPort = body.internalPort === undefined || body.internalPort === "" ? externalPort : parsePortSpec(body.internalPort)
  const internalIp = ip(body.internalIp)
  if (!externalPort || !internalPort || !internalIp) return null
  // A range maps onto a range of the same size.
  if (span(externalPort) !== span(internalPort)) return null
  return { name, protocol, externalPort, internalPort, internalIp }
}

/** A TP-Link account e-mail, loosely checked. */
export function parseAccountEmail(v: unknown): string | null {
  if (typeof v !== "string") return null
  const e = v.trim()
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null
}
