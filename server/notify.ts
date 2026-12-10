import type { Client, NotifyChannel, NotifyResult, Overview } from "../shared/types.ts"
import { OUTAGE_MIN_MS, hasChannel, msg, weeklyReport, type NotifyHistory, type NotifyMessage, type NotifyStore } from "../shared/notify.ts"
import type { RouterMemory } from "./memory.ts"

const SEND_TIMEOUT = 10_000
const RETRY_FOR = 60 * 60_000
const MAX_QUEUE = 20
const HISTORY_DAYS = 30
const MAX_HISTORY = 500

const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)

async function post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SEND_TIMEOUT),
    redirect: "error",
  })
  if (!res.ok) {
    let detail = ""
    try {
      const j = (await res.json()) as { description?: string; error?: string }
      detail = j.description ?? j.error ?? ""
    } catch {
      /* not JSON */
    }
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ""}`)
  }
}

/** ntfy's JSON publishing: POST to the server's root with the topic in the body (titles may hold any text). */
function ntfy(s: NonNullable<NotifyStore["ntfy"]>, m: NotifyMessage) {
  const u = new URL(s.url)
  const parts = u.pathname.split("/").filter(Boolean)
  const topic = parts.pop()!
  const root = `${u.origin}/${parts.map((p) => `${p}/`).join("")}`
  const urgent = m.event === "node_down" || m.event === "wan_down"
  return post(
    root,
    { topic, title: m.title, message: m.body, tags: [urgent ? "warning" : m.event === "report" ? "bar_chart" : "satellite_antenna"], priority: urgent ? 4 : 3 },
    s.token ? { authorization: `Bearer ${s.token}` } : {},
  )
}

function telegram(s: NonNullable<NotifyStore["telegram"]>, m: NotifyMessage) {
  return post(`https://api.telegram.org/bot${s.token}/sendMessage`, {
    chat_id: s.chatId,
    text: `<b>${escapeHtml(m.title)}</b>\n${escapeHtml(m.body)}`,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  })
}

function webhook(s: NonNullable<NotifyStore["webhook"]>, m: NotifyMessage, router: string) {
  return post(s.url, { event: m.event, title: m.title, message: m.body, time: new Date().toISOString(), router })
}

/** Error text safe to show: never the Telegram URL, which holds the bot token. */
function reason(err: unknown, secrets: (string | undefined)[]): string {
  const e = err as Error & { cause?: { code?: string } }
  let text = e?.name === "TimeoutError" ? "timeout" : (e?.cause?.code ?? e?.message ?? String(err))
  for (const s of secrets) if (s) text = text.split(s).join("…")
  return text.slice(0, 200)
}

interface Outage {
  since: number
  name: string
  told: boolean
}

/**
 * Turns what the tracker sees into alerts, per router. Outages are only reported once they last
 * OUTAGE_MIN_MS, so a Deco reboot stays quiet; messages that reach no channel are retried for an hour.
 */
export class Notifier {
  private lastEventId = 0
  private down = new Map<string, Outage>()
  private queue: { m: NotifyMessage; t: number }[] = []
  private sending = false
  /** new devices seen while a previous round was still sending */
  private freshBuf: Client[] = []

  constructor(
    private memory: RouterMemory,
    private router: string,
    private demo = false,
  ) {}

  private get s(): NotifyStore {
    return this.memory.notify
  }

  /** Whether the server should keep watching this router on its own. */
  active(): boolean {
    const s = this.s
    return hasChannel(s) && (s.events.newDevice || s.events.nodeDown || s.events.wanDown || s.report.enable)
  }

  async deliver(m: NotifyMessage): Promise<NotifyResult[]> {
    const s = this.s
    const jobs: [NotifyChannel, () => Promise<void>][] = []
    if (s.ntfy) jobs.push(["ntfy", () => ntfy(s.ntfy!, m)])
    if (s.telegram) jobs.push(["telegram", () => telegram(s.telegram!, m)])
    if (s.webhook) jobs.push(["webhook", () => webhook(s.webhook!, m, this.router)])
    // Demo visitors share one fake router: nothing they type is ever called.
    if (this.demo) return jobs.map(([channel]) => ({ channel, ok: true }))
    return Promise.all(
      jobs.map(async ([channel, run]) => {
        try {
          await run()
          return { channel, ok: true }
        } catch (err) {
          const error = reason(err, [s.telegram?.token, s.ntfy?.token])
          console.warn(`[notify] ${channel} failed: ${error}`)
          return { channel, ok: false, error }
        }
      }),
    )
  }

  /** Sends, and keeps the message for a later try when no channel took it. */
  private async send(m: NotifyMessage, retry = true) {
    const results = await this.deliver(m)
    if (retry && results.length && results.every((r) => !r.ok) && this.queue.length < MAX_QUEUE) this.queue.push({ m, t: Date.now() })
  }

  test() {
    return this.deliver(msg.test(this.s.lang))
  }

  private record(h: NotifyHistory) {
    const s = this.s
    const cutoff = Date.now() - HISTORY_DAYS * 86_400_000
    const history = [...(s.history ?? []).filter((x) => x.t >= cutoff), h].slice(-MAX_HISTORY)
    this.memory.setNotify({ ...s, history }, true)
  }

  report(o: Overview) {
    const s = this.s
    return this.deliver(
      weeklyReport({
        now: Date.now(),
        lang: s.lang,
        history: s.history ?? [],
        known: this.memory.knownList(),
        since: this.memory.since,
        clientsOnline: o.clients.filter((c) => c.online).length,
        nodes: o.nodes.map((n) => ({ name: n.name, online: n.online })),
      }),
    )
  }

  /** Called with every fresh overview (from a dashboard or from the server's own watch). */
  async observe(o: Overview, newClients: Client[]): Promise<void> {
    this.freshBuf.push(...newClients)
    if (this.sending) return
    this.sending = true
    const fresh = this.freshBuf.splice(0, this.freshBuf.length)
    try {
      const s = this.s
      const now = Date.now()
      const lang = s.lang

      // Messages that reached nobody: try again while they still mean something.
      const pending = this.queue.filter((q) => now - q.t < RETRY_FOR)
      this.queue = []
      for (const q of pending) await this.send(q.m)

      const events = (o.events ?? []).filter((e) => e.id > this.lastEventId).sort((a, b) => a.id - b.id)
      if (events.length) this.lastEventId = events[events.length - 1].id
      for (const e of events) {
        const key = e.type.startsWith("wan") ? "wan" : (e.mac ?? e.name)
        if (e.type === "node_down" || e.type === "wan_down") {
          if (!this.down.has(key)) this.down.set(key, { since: e.t, name: e.name, told: false })
          continue
        }
        if (e.type !== "node_up" && e.type !== "wan_up") continue
        const d = this.down.get(key)
        this.down.delete(key)
        if (!d || e.t - d.since < OUTAGE_MIN_MS) continue
        const minutes = (e.t - d.since) / 60_000
        this.record({ t: d.since, kind: e.type === "wan_up" ? "wan_down" : "node_down", name: d.name, minutes })
        if (e.type === "wan_up" && s.events.wanDown) await this.send(msg.wanUp(lang, d.since, e.t))
        if (e.type === "node_up" && d.told && s.events.nodeDown) await this.send(msg.nodeUp(lang, d.name, minutes))
      }

      for (const [key, d] of this.down) {
        if (d.told || now - d.since < OUTAGE_MIN_MS) continue
        d.told = true
        // With the internet down only a webhook on the local network can be reached: no retry, "back" follows.
        if (key === "wan") {
          if (s.events.wanDown) await this.send(msg.wanDown(lang, d.since), false)
        } else if (s.events.nodeDown) await this.send(msg.nodeDown(lang, d.name, d.since))
      }

      if (fresh.length) {
        for (const c of fresh) this.record({ t: now, kind: "new_device", name: c.name })
        if (s.events.newDevice) {
          const nodeName = (mac?: string) => o.nodes.find((n) => n.mac === mac)?.name
          await this.send(msg.newDevices(lang, fresh.map((c) => ({ name: c.name, ip: c.ip, node: nodeName(c.nodeMac) }))))
        }
      }

      // Weekly report, at the chosen hour of the chosen day (server time).
      const r = this.s.report
      const d = new Date(now)
      if (r.enable && hasChannel(this.s) && (d.getDay() + 6) % 7 === r.day && d.getHours() === r.hour && now - (this.s.lastReport ?? 0) > 23 * 3600_000) {
        const results = await this.report(o)
        if (results.some((x) => x.ok)) this.memory.setNotify({ ...this.s, lastReport: now })
      }
    } finally {
      this.sending = false
    }
  }
}
