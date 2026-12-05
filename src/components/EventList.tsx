import { Globe, LogIn, LogOut, Router, type LucideIcon } from "lucide-react"
import type { NetEvent, NetEventType } from "../../shared/types"
import { formatClock, timeAgo } from "@/lib/format"
import { useI18n, type TFn } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const meta: Record<NetEventType, { icon: LucideIcon; tone: "ok" | "off" | "bad" }> = {
  client_join: { icon: LogIn, tone: "ok" },
  client_leave: { icon: LogOut, tone: "off" },
  node_up: { icon: Router, tone: "ok" },
  node_down: { icon: Router, tone: "bad" },
  wan_up: { icon: Globe, tone: "ok" },
  wan_down: { icon: Globe, tone: "bad" },
}

export function eventText(t: TFn, e: NetEvent): string {
  if (e.type === "client_join") return e.detail ? t("event.client_join_at", { name: e.name, node: e.detail }) : t("event.client_join", { name: e.name })
  return t(`event.${e.type}`, { name: e.name })
}

export function EventList({ events, dense, empty }: { events: NetEvent[]; dense?: boolean; empty: string }) {
  const { t, locale } = useI18n()
  if (!events.length) return <div className="py-8 text-center text-sm text-muted-foreground">{empty}</div>
  return (
    <ul className={cn("divide-y", dense && "divide-y-0")}>
      {events.map((e) => {
        const m = meta[e.type]
        return (
          <li key={e.id} className={cn("flex items-center gap-3", dense ? "py-1.5" : "px-4 py-2.5")}>
            <div
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full",
                m.tone === "ok" && "bg-success/12 text-success-ink",
                m.tone === "bad" && "bg-critical/12 text-critical-ink",
                m.tone === "off" && "bg-muted text-muted-foreground",
              )}
            >
              <m.icon className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{eventText(t, e)}</div>
              {!dense && e.mac && <div className="truncate font-mono text-[11px] text-muted-foreground">{e.mac}</div>}
            </div>
            <time className="shrink-0 text-xs text-muted-foreground tabular" dateTime={new Date(e.t).toISOString()} title={new Date(e.t).toLocaleString(locale)}>
              {dense ? timeAgo(e.t, locale) : formatClock(e.t, locale)}
            </time>
          </li>
        )
      })}
    </ul>
  )
}
