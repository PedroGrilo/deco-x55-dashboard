import type { ParentalBedtime, ParentalInput, ParentalLimits } from "./types.ts"

// Shared by the server and the static demo build: no Node imports here.

type Body = Record<string, unknown>

export const PROFILE_NAME_MAX = 32
/** Blocked websites per profile (the X55 reports black_list_max_count 32). */
export const WEBSITES_MAX = 32
export const DAY_MINUTES = 1440
/** Shortest daily limit the dashboard offers. */
export const LIMIT_MIN = 15

const MAC = /^([0-9A-F]{2}-){5}[0-9A-F]{2}$/
/** A host name, or a keyword the router matches inside addresses (letters, digits, dots, dashes). */
const SITE = /^(?=.{1,64}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/

/** "https://www.YouTube.com/watch" -> "youtube.com"; null when it is not a usable name. */
export function normalizeWebsite(v: unknown): string | null {
  if (typeof v !== "string") return null
  let s = v.trim().toLowerCase()
  s = s.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "")
  return SITE.test(s) ? s : null
}

export const normalizeMac = (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase().replace(/:/g, "-") : "")

const minutes = (v: unknown, min: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= DAY_MINUTES ? v : undefined)

function parseLimits(v: unknown): ParentalLimits | null {
  if (!v || typeof v !== "object") return null
  const b = v as Body
  const one = (x: unknown) => (x === null ? null : minutes(x, LIMIT_MIN))
  const workday = one(b.workday)
  const weekend = one(b.weekend)
  return workday === undefined || weekend === undefined ? null : { workday, weekend }
}

function parseBedtime(v: unknown): ParentalBedtime | null | undefined {
  if (v === null) return null
  if (!v || typeof v !== "object") return undefined
  const b = v as Body
  const start = typeof b.start === "number" && Number.isInteger(b.start) && b.start >= 0 && b.start < DAY_MINUTES ? b.start : undefined
  const end = typeof b.end === "number" && Number.isInteger(b.end) && b.end >= 0 && b.end < DAY_MINUTES ? b.end : undefined
  return start === undefined || end === undefined || start === end ? undefined : { start, end }
}

export function parseParentalInput(b: Body): ParentalInput | null {
  const name = typeof b.name === "string" ? b.name.trim() : ""
  if (!name || [...name].length > PROFILE_NAME_MAX) return null
  if (!Array.isArray(b.clients) || b.clients.length > 64) return null
  const clients = [...new Set(b.clients.map(normalizeMac))]
  if (clients.some((m) => !MAC.test(m))) return null
  const limits = parseLimits(b.limits)
  const bedtime = parseBedtime(b.bedtime)
  if (!limits || bedtime === undefined) return null
  if (!Array.isArray(b.websites) || b.websites.length > WEBSITES_MAX) return null
  const websites = [...new Set(b.websites.map(normalizeWebsite))]
  if (websites.some((w) => w === null)) return null
  return { name, clients, limits, bedtime, websites: websites as string[] }
}

export const parsePause = (b: Body) => (typeof b.paused === "boolean" ? b.paused : null)
