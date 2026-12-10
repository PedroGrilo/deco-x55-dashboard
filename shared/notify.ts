import type { NotifySettings, NotifyUpdate } from "./types.ts"

// Shared by the server, the static demo and the dashboard's form: no Node imports here.

type Body = Record<string, unknown>

/** What the data file keeps per router. Tokens live only here, never in an API reply. */
export interface NotifyStore {
  ntfy?: { url: string; token?: string }
  telegram?: { chatId: string; token: string }
  webhook?: { url: string }
  events: NotifySettings["events"]
  report: NotifySettings["report"]
  lang: "pt" | "en"
  lastReport?: number
  history?: NotifyHistory[]
}

/** What the weekly report counts, kept for 30 days. */
export interface NotifyHistory {
  t: number
  kind: "new_device" | "node_down" | "wan_down"
  name: string
  /** how long it lasted, for outages */
  minutes?: number
}

export interface NotifyMessage {
  event: "test" | "new_device" | "node_down" | "node_up" | "wan_down" | "wan_up" | "report"
  title: string
  body: string
}

export const defaultNotify = (): NotifyStore => ({
  events: { newDevice: true, nodeDown: true, wanDown: true },
  report: { enable: false, day: 0, hour: 9 },
  lang: "pt",
})

export const NOTIFY_URL_MAX = 300
/** Outages shorter than this are not reported (a Deco reboot is about two minutes). */
export const OUTAGE_MIN_MS = 3 * 60_000

function httpUrl(v: unknown, needPath = false): string | null {
  if (typeof v !== "string" || v.length > NOTIFY_URL_MAX) return null
  try {
    const u = new URL(v.trim())
    if (u.protocol !== "http:" && u.protocol !== "https:") return null
    if (u.username || u.password) return null
    if (needPath && u.pathname.replace(/\/+$/, "").length < 2) return null
    return u.toString()
  } catch {
    return null
  }
}

const TELEGRAM_TOKEN = /^\d{5,15}:[\w-]{30,60}$/
const TELEGRAM_CHAT = /^(-?\d{1,20}|@[A-Za-z][\w]{3,31})$/
const NTFY_TOKEN = /^[\x21-\x7e]{1,200}$/

/** Validates a NotifyUpdate body; null when anything in it is malformed. */
export function parseNotifyUpdate(b: Body): NotifyUpdate | null {
  const u: NotifyUpdate = {}
  if ("ntfy" in b) {
    const v = b.ntfy as Body | null
    if (v === null) u.ntfy = null
    else {
      const url = httpUrl(v?.url, true)
      if (!url) return null
      const token = v.token
      if (token !== undefined && token !== null && (typeof token !== "string" || (token !== "" && !NTFY_TOKEN.test(token)))) return null
      u.ntfy = { url, ...(token === undefined ? {} : { token: token ? String(token) : null }) }
    }
  }
  if ("telegram" in b) {
    const v = b.telegram as Body | null
    if (v === null) u.telegram = null
    else {
      const chatId = typeof v?.chatId === "string" ? v.chatId.trim() : ""
      if (!TELEGRAM_CHAT.test(chatId)) return null
      if (v.token !== undefined && (typeof v.token !== "string" || !TELEGRAM_TOKEN.test(v.token.trim()))) return null
      u.telegram = { chatId, ...(v.token !== undefined ? { token: (v.token as string).trim() } : {}) }
    }
  }
  if ("webhook" in b) {
    const v = b.webhook as Body | null
    if (v === null) u.webhook = null
    else {
      const url = httpUrl(v?.url)
      if (!url) return null
      u.webhook = { url }
    }
  }
  if ("events" in b) {
    const v = b.events as Body
    if (!v || typeof v !== "object") return null
    const events: NotifyUpdate["events"] = {}
    for (const k of ["newDevice", "nodeDown", "wanDown"] as const) {
      if (v[k] === undefined) continue
      if (typeof v[k] !== "boolean") return null
      events[k] = v[k] as boolean
    }
    u.events = events
  }
  if ("report" in b) {
    const v = b.report as Body
    if (!v || typeof v !== "object") return null
    const report: NotifyUpdate["report"] = {}
    if (v.enable !== undefined) {
      if (typeof v.enable !== "boolean") return null
      report.enable = v.enable
    }
    for (const [k, max] of [["day", 6], ["hour", 23]] as const) {
      if (v[k] === undefined) continue
      if (typeof v[k] !== "number" || !Number.isInteger(v[k]) || (v[k] as number) < 0 || (v[k] as number) > max) return null
      report[k] = v[k] as number
    }
    u.report = report
  }
  if ("lang" in b) {
    if (b.lang !== "pt" && b.lang !== "en") return null
    u.lang = b.lang
  }
  return Object.keys(u).length ? u : null
}

/** Applies an update to the stored settings; a new channel without its token is refused. */
export function applyNotifyUpdate(s: NotifyStore, u: NotifyUpdate): NotifyStore | null {
  const next: NotifyStore = { ...s, events: { ...s.events, ...u.events }, report: { ...s.report, ...u.report }, lang: u.lang ?? s.lang }
  if (u.ntfy === null) delete next.ntfy
  else if (u.ntfy) {
    const token = u.ntfy.token === undefined ? s.ntfy?.token : (u.ntfy.token ?? undefined)
    next.ntfy = { url: u.ntfy.url, ...(token ? { token } : {}) }
  }
  if (u.telegram === null) delete next.telegram
  else if (u.telegram) {
    const token = u.telegram.token ?? s.telegram?.token
    if (!token) return null
    next.telegram = { chatId: u.telegram.chatId, token }
  }
  if (u.webhook === null) delete next.webhook
  else if (u.webhook) next.webhook = { url: u.webhook.url }
  return next
}

export const hasChannel = (s: NotifyStore) => !!(s.ntfy || s.telegram || s.webhook)

/** The settings as the dashboard may see them. */
export function publicNotify(s: NotifyStore, extra: { unattended: boolean; timeZone: string }): NotifySettings {
  return {
    ntfy: s.ntfy ? { url: s.ntfy.url, hasToken: !!s.ntfy.token } : null,
    telegram: s.telegram ? { chatId: s.telegram.chatId, hasToken: true } : null,
    webhook: s.webhook ? { url: s.webhook.url } : null,
    events: s.events,
    report: s.report,
    lang: s.lang,
    lastReport: s.lastReport ?? null,
    ...extra,
  }
}

// ---- Message text ----

const TEXT = {
  pt: {
    test_title: "Teste do Deco Network",
    test_body: "Se estás a ler isto, os avisos do dashboard chegam aqui.",
    new_title: (n: number) => (n === 1 ? "Novo dispositivo na rede" : `${n} dispositivos novos na rede`),
    new_line: (name: string, ip: string, node?: string) => `${name}${ip ? ` (${ip})` : ""}${node ? ` ligou-se ao Deco ${node}` : " ligou-se à rede"}.`,
    node_down_title: (name: string) => `Deco ${name} offline`,
    node_down_body: (name: string, at: string) => `O Deco ${name} está offline desde as ${at}.`,
    node_up_title: (name: string) => `Deco ${name} de volta`,
    node_up_body: (name: string, d: string) => `O Deco ${name} voltou depois de ${d} offline.`,
    wan_down_title: "Sem internet",
    wan_down_body: (at: string) => `A ligação à internet caiu às ${at}.`,
    wan_up_title: "Internet de volta",
    wan_up_body: (d: string, from: string, to: string) => `A internet esteve em baixo ${d} (${from}–${to}).`,
    report_title: "Resumo semanal da rede",
    report_week: (from: string, to: string) => `Semana de ${from} a ${to}`,
    report_seen: (n: number) => `• ${n} ${n === 1 ? "dispositivo ligou-se" : "dispositivos ligaram-se"} à rede`,
    report_new: (n: number, names: string) => (n ? `• ${n} ${n === 1 ? "dispositivo novo" : "dispositivos novos"}: ${names}` : "• Nenhum dispositivo novo"),
    report_nodes: (n: number, d: string, names: string) => (n ? `• Decos offline ${n} ${n === 1 ? "vez" : "vezes"} (${d} no total): ${names}` : "• Decos sempre online"),
    report_wan: (n: number, d: string) => (n ? `• Internet em baixo ${n} ${n === 1 ? "vez" : "vezes"} (${d} no total)` : "• Internet sem quebras"),
    report_now: (clients: number, up: number, total: number) => `Agora: ${clients} ${clients === 1 ? "dispositivo" : "dispositivos"} online, ${up} de ${total} Decos online.`,
    report_gap: "Nota: o dashboard só regista o que acontece enquanto está a vigiar o router.",
    and_more: (n: number) => `e mais ${n}`,
  },
  en: {
    test_title: "Deco Network test",
    test_body: "If you can read this, the dashboard's alerts reach you here.",
    new_title: (n: number) => (n === 1 ? "New device on the network" : `${n} new devices on the network`),
    new_line: (name: string, ip: string, node?: string) => `${name}${ip ? ` (${ip})` : ""} joined${node ? ` the ${node} Deco` : " the network"}.`,
    node_down_title: (name: string) => `Deco ${name} offline`,
    node_down_body: (name: string, at: string) => `The ${name} Deco has been offline since ${at}.`,
    node_up_title: (name: string) => `Deco ${name} back`,
    node_up_body: (name: string, d: string) => `The ${name} Deco is back after ${d} offline.`,
    wan_down_title: "Internet down",
    wan_down_body: (at: string) => `The internet connection dropped at ${at}.`,
    wan_up_title: "Internet back",
    wan_up_body: (d: string, from: string, to: string) => `The internet was down for ${d} (${from}–${to}).`,
    report_title: "Weekly network summary",
    report_week: (from: string, to: string) => `Week of ${from} to ${to}`,
    report_seen: (n: number) => `• ${n} ${n === 1 ? "device" : "devices"} used the network`,
    report_new: (n: number, names: string) => (n ? `• ${n} new ${n === 1 ? "device" : "devices"}: ${names}` : "• No new devices"),
    report_nodes: (n: number, d: string, names: string) => (n ? `• Decos offline ${n} ${n === 1 ? "time" : "times"} (${d} in total): ${names}` : "• Decos always online"),
    report_wan: (n: number, d: string) => (n ? `• Internet down ${n} ${n === 1 ? "time" : "times"} (${d} in total)` : "• Internet without drops"),
    report_now: (clients: number, up: number, total: number) => `Now: ${clients} ${clients === 1 ? "device" : "devices"} online, ${up} of ${total} Decos online.`,
    report_gap: "Note: the dashboard only records what happens while it is watching the router.",
    and_more: (n: number) => `and ${n} more`,
  },
}

const locale = (lang: "pt" | "en") => (lang === "pt" ? "pt-PT" : "en-GB")
export const clock = (t: number, lang: "pt" | "en") => new Date(t).toLocaleTimeString(locale(lang), { hour: "2-digit", minute: "2-digit" })
const day = (t: number, lang: "pt" | "en") => new Date(t).toLocaleDateString(locale(lang), { day: "numeric", month: "long" })

export function duration(minutes: number): string {
  const m = Math.max(1, Math.round(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${h} h`
  return `${Math.floor(h / 24)} d ${h % 24} h`
}

function names(list: string[], lang: "pt" | "en", max = 8): string {
  const shown = list.slice(0, max).join(", ")
  return list.length > max ? `${shown} ${TEXT[lang].and_more(list.length - max)}` : shown
}

export const msg = {
  test: (lang: "pt" | "en"): NotifyMessage => ({ event: "test", title: TEXT[lang].test_title, body: TEXT[lang].test_body }),
  newDevices: (lang: "pt" | "en", list: { name: string; ip: string; node?: string }[]): NotifyMessage => ({
    event: "new_device",
    title: TEXT[lang].new_title(list.length),
    body: list.slice(0, 10).map((c) => TEXT[lang].new_line(c.name, c.ip, c.node)).join("\n") + (list.length > 10 ? `\n${TEXT[lang].and_more(list.length - 10)}` : ""),
  }),
  nodeDown: (lang: "pt" | "en", name: string, since: number): NotifyMessage => ({ event: "node_down", title: TEXT[lang].node_down_title(name), body: TEXT[lang].node_down_body(name, clock(since, lang)) }),
  nodeUp: (lang: "pt" | "en", name: string, minutes: number): NotifyMessage => ({ event: "node_up", title: TEXT[lang].node_up_title(name), body: TEXT[lang].node_up_body(name, duration(minutes)) }),
  wanDown: (lang: "pt" | "en", since: number): NotifyMessage => ({ event: "wan_down", title: TEXT[lang].wan_down_title, body: TEXT[lang].wan_down_body(clock(since, lang)) }),
  wanUp: (lang: "pt" | "en", from: number, to: number): NotifyMessage => ({
    event: "wan_up",
    title: TEXT[lang].wan_up_title,
    body: TEXT[lang].wan_up_body(duration((to - from) / 60_000), clock(from, lang), clock(to, lang)),
  }),
}

export interface ReportInput {
  now: number
  lang: "pt" | "en"
  history: NotifyHistory[]
  /** remembered clients: when each was first and last seen */
  known: { name: string; firstSeen: number; lastSeen: number }[]
  /** when the dashboard first listed the clients: those were already there, not new */
  since: number
  clientsOnline: number
  nodes: { name: string; online: boolean }[]
}

const WEEK = 7 * 86_400_000

/** The weekly summary, from what the dashboard saw in the last seven days. */
export function weeklyReport(r: ReportInput): NotifyMessage {
  const T = TEXT[r.lang]
  const from = r.now - WEEK
  const week = r.history.filter((h) => h.t >= from)
  const seen = r.known.filter((k) => k.lastSeen >= from).length
  const fresh = r.known.filter((k) => k.firstSeen >= from && k.firstSeen > r.since).sort((a, b) => a.firstSeen - b.firstSeen)
  const nodeOut = week.filter((h) => h.kind === "node_down")
  const wanOut = week.filter((h) => h.kind === "wan_down")
  const sum = (l: NotifyHistory[]) => duration(l.reduce((s, h) => s + (h.minutes ?? 0), 0))
  return {
    event: "report",
    title: T.report_title,
    body: [
      T.report_week(day(from, r.lang), day(r.now, r.lang)),
      "",
      T.report_seen(seen),
      T.report_new(fresh.length, names(fresh.map((k) => k.name), r.lang)),
      T.report_nodes(nodeOut.length, sum(nodeOut), names([...new Set(nodeOut.map((h) => h.name))], r.lang)),
      T.report_wan(wanOut.length, sum(wanOut)),
      "",
      T.report_now(r.clientsOnline, r.nodes.filter((n) => n.online).length, r.nodes.length),
      T.report_gap,
    ].join("\n"),
  }
}
