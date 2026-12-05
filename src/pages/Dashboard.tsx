import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowDown, ArrowUp, ArrowUpCircle, ChevronRight, Gauge, Globe, Router, Users, type LucideIcon } from "lucide-react"
import { useHistory, useOverview } from "@/lib/api"
import { clientIcon, connectionLabel, formatBytes, formatDuration, formatMs, formatPercent, formatRate, ratio } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { EventList } from "@/components/EventList"
import { LatencyChart } from "@/components/LatencyChart"
import { Meter } from "@/components/Meter"
import { Sparkline } from "@/components/Sparkline"
import { StatusDot, type Status } from "@/components/StatusDot"
import { ThroughputChart } from "@/components/ThroughputChart"
import { Topology } from "@/components/Topology"

function Tile({ icon: Icon, label, value, sub, status, trend, trendColor }: { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; status?: Status; trend?: number[]; trendColor?: string }) {
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <div className="flex items-center gap-2 text-xs font-medium whitespace-nowrap text-muted-foreground">
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{label}</span>
          {status && <StatusDot status={status} className="ml-auto" />}
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xl font-semibold tracking-tight whitespace-nowrap xl:text-2xl">{value}</div>
            {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
          </div>
          {trend && (
            <div className="hidden w-20 shrink-0 sm:block xl:w-24">
              <Sparkline data={trend} color={trendColor} />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function Panel({ title, action, children, className, contentClassName }: { title: string; action?: ReactNode; children: ReactNode; className?: string; contentClassName?: string }) {
  return (
    <Card className={cn("gap-4", className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  )
}

const MoreLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="flex items-center text-xs text-muted-foreground transition-colors hover:text-foreground">
    {children} <ChevronRight className="size-3" />
  </Link>
)

const Swatch = ({ color }: { color: string }) => <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />

export default function DashboardPage() {
  const { data, isPending } = useOverview()
  const history = useHistory()
  const { t } = useI18n()

  if (isPending || !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    )
  }

  const online = data.clients.filter((c) => c.online)
  const wired = online.filter((c) => c.wired).length
  const down = online.reduce((s, c) => s + c.downSpeed, 0)
  const up = online.reduce((s, c) => s + c.upSpeed, 0)
  const nodesOnline = data.nodes.filter((n) => n.online).length
  const updates = data.nodes.filter((n) => n.newVersion).length
  const top = [...online].sort((a, b) => b.downSpeed + b.upSpeed - (a.downSpeed + a.upSpeed)).slice(0, 6)
  const busiest = [...data.nodes].sort((a, b) => (b.downSpeed ?? 0) + (b.upSpeed ?? 0) - ((a.downSpeed ?? 0) + (a.upSpeed ?? 0)))
  const busiestMax = Math.max(...busiest.map((n) => (n.downSpeed ?? 0) + (n.upSpeed ?? 0)), 1)
  const ssid = data.wifi[0]?.host.ssid
  const nodeName = (mac?: string) => data.nodes.find((n) => n.mac === mac)?.name
  const wanUp = !!data.wan?.connected
  const probes = data.latency?.targets ?? []
  const replies = probes.map((p) => p.ms).filter((m): m is number => m !== null)
  const best = replies.length ? Math.min(...replies) : null
  const totalUsage = data.clients.reduce((s, c) => s + (c.usageDown ?? 0) + (c.usageUp ?? 0), 0)

  // Colour follows the band, not its rank: a band keeps its hue even when another one is empty.
  const bands = [
    { key: "band5", label: "5 GHz", n: online.filter((c) => !c.wired && c.connectionType.startsWith("band5")).length, color: "var(--chart-1)" },
    { key: "band2_4", label: "2.4 GHz", n: online.filter((c) => !c.wired && c.connectionType === "band2_4").length, color: "var(--chart-2)" },
    { key: "band6", label: "6 GHz", n: online.filter((c) => !c.wired && c.connectionType === "band6").length, color: "var(--chart-3)" },
    { key: "wired", label: t("conn.wired"), n: wired, color: "var(--chart-4)" },
  ].filter((b) => b.n > 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile
          icon={Globe}
          label={t("nav.internet")}
          value={wanUp ? t("common.online") : t("common.offline")}
          sub={
            <span>
              <span className="font-mono">{data.wan?.ip || t("dash.no_wan_ip")}</span>
              {best !== null && <span className="tabular"> · {formatMs(best)}</span>}
            </span>
          }
          status={wanUp ? "ok" : "bad"}
        />
        <Tile
          icon={Users}
          label={t("nav.clients")}
          value={online.length}
          sub={t("dash.clients_split", { wifi: online.length - wired, wired })}
          trend={history.map((s) => s.clients)}
          trendColor="var(--muted-foreground)"
        />
        <Tile
          icon={Router}
          label="Decos"
          value={`${nodesOnline}/${data.nodes.length}`}
          sub={
            nodesOnline !== data.nodes.length ? (
              t("dash.nodes_down")
            ) : updates > 0 ? (
              <span className="flex items-center gap-1">
                <ArrowUpCircle className="size-3 text-brand" /> {t("dash.updates", { n: updates })}
              </span>
            ) : (
              t("dash.nodes_ok")
            )
          }
          status={nodesOnline === data.nodes.length ? "ok" : "warn"}
        />
        <Tile
          icon={Gauge}
          label={t("dash.throughput")}
          value={
            <span className="flex items-center gap-1">
              <ArrowDown className="size-4 shrink-0 text-muted-foreground" />
              {formatRate(down)}
            </span>
          }
          sub={
            <span className="flex items-center gap-1 tabular">
              <ArrowUp className="size-3" /> {formatRate(up)}
            </span>
          }
          trend={history.map((s) => s.down)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Panel
          className="xl:col-span-7"
          title={t("dash.topology")}
          action={
            ssid && (
              <span className="text-xs text-muted-foreground">
                SSID <span className="font-medium text-foreground">{ssid}</span>
              </span>
            )
          }
        >
          <Topology nodes={data.nodes} wan={data.wan} up={up} />
        </Panel>

        <Panel className="xl:col-span-5" title={t("dash.internet_health")} action={<MoreLink to="/internet">{t("action.details")}</MoreLink>}>
          <div className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <div className="text-xs text-muted-foreground">{t("internet.latency")}</div>
              <div className="text-2xl font-semibold tracking-tight">{formatMs(best)}</div>
            </div>
            <div className="flex flex-col gap-0.5 pb-0.5 text-xs">
              {probes.map((p) => (
                <span key={p.host} className="flex items-center gap-2">
                  <StatusDot status={p.ms === null ? "bad" : "ok"} className="size-1.5" />
                  <span className="font-mono text-muted-foreground">{p.host.replace(/:443$/, "")}</span>
                  <span className="tabular">{p.ms === null ? t("internet.no_reply") : formatMs(p.ms)}</span>
                </span>
              ))}
            </div>
          </div>
          <LatencyChart history={data.latency?.history ?? []} height={170} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Panel
          className="xl:col-span-7"
          title={t("dash.traffic")}
          action={
            <div className="flex gap-4 text-xs">
              <span className="flex items-center gap-1.5">
                <Swatch color="var(--chart-1)" />
                <span className="text-muted-foreground">{t("common.download")}</span>
                <span className="font-medium tabular">{formatRate(down)}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Swatch color="var(--chart-2)" />
                <span className="text-muted-foreground">{t("common.upload")}</span>
                <span className="font-medium tabular">{formatRate(up)}</span>
              </span>
            </div>
          }
        >
          <ThroughputChart data={history} />
        </Panel>

        <Panel className="xl:col-span-5" title={t("dash.top_clients")} action={<MoreLink to="/clients">{t("action.view_all")}</MoreLink>} contentClassName="space-y-0.5 px-3">
          {top.map((c) => {
            const Icon = clientIcon(c.clientType, c.wired)
            return (
              <Link key={c.mac} to={`/clients?mac=${encodeURIComponent(c.mac)}`} className="flex items-center gap-3 rounded-lg px-3 py-1.5 transition-colors hover:bg-accent/70">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground/70">
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{c.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {connectionLabel(t, c.connectionType, c.wired)}
                    {nodeName(c.nodeMac) && ` · ${nodeName(c.nodeMac)}`}
                    {(c.usageDown ?? 0) + (c.usageUp ?? 0) > 0 && ` · ${formatBytes((c.usageDown ?? 0) + (c.usageUp ?? 0))}`}
                  </div>
                </div>
                <div className="text-right text-xs tabular">
                  <div className="flex items-center justify-end gap-1">
                    <ArrowDown className="size-3 text-muted-foreground" />
                    {formatRate(c.downSpeed)}
                  </div>
                  <div className="flex items-center justify-end gap-1 text-muted-foreground">
                    <ArrowUp className="size-3" />
                    {formatRate(c.upSpeed)}
                  </div>
                </div>
              </Link>
            )
          })}
          {top.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">{t("dash.no_clients")}</div>}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title={t("dash.top_nodes")} action={<MoreLink to="/devices">{t("action.details")}</MoreLink>} contentClassName="space-y-4">
          {busiest.map((n) => {
            const rate = (n.downSpeed ?? 0) + (n.upSpeed ?? 0)
            return (
              <div key={n.mac}>
                <div className="flex items-center gap-2 text-sm">
                  <StatusDot status={n.online ? "ok" : "off"} />
                  <span className="min-w-0 flex-1 truncate font-medium">{n.name}</span>
                  <span className="text-xs text-muted-foreground tabular">{t("dash.n_clients", { n: n.clientCount })}</span>
                  <span className="w-20 text-right text-xs tabular">{formatRate(rate)}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-chart-1/15">
                  <div className="h-full rounded-full bg-chart-1 transition-[width] duration-500" style={{ width: `${(rate / busiestMax) * 100}%` }} />
                </div>
              </div>
            )
          })}
        </Panel>

        <Panel className="xl:col-span-4" title={t("dash.system_health")} contentClassName="space-y-5">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">{t("dash.cpu")}</span>
              <span className="font-medium tabular">{formatPercent(data.performance?.cpu)}</span>
            </div>
            <Meter value={ratio(data.performance?.cpu)} label={t("dash.cpu")} />
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">{t("dash.memory")}</span>
              <span className="font-medium tabular">{formatPercent(data.performance?.mem)}</span>
            </div>
            <Meter value={ratio(data.performance?.mem)} label={t("dash.memory")} />
          </div>
          <div className="space-y-2">
            <div className="text-xs text-muted-foreground">{t("dash.clients_by_band")}</div>
            <div className="flex h-2 gap-0.5" role="img" aria-label={bands.map((b) => `${b.label}: ${b.n}`).join(", ")}>
              {bands.map((b) => (
                <div key={b.key} className="min-w-1.5 rounded-full" style={{ flex: `${b.n} 0 0`, background: b.color }} title={`${b.label}: ${b.n}`} />
              ))}
              {bands.length === 0 && <div className="flex-1 rounded-full bg-muted" />}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {bands.map((b) => (
                <span key={b.key} className="flex items-center gap-1.5">
                  <Swatch color={b.color} /> {b.label} <span className="text-muted-foreground tabular">{b.n}</span>
                </span>
              ))}
            </div>
          </div>
          {data.trackingSince && (
            <div className="flex justify-between border-t pt-3 text-xs">
              <span className="text-muted-foreground">{t("dash.usage_since", { time: formatDuration(Date.now() - data.trackingSince) })}</span>
              <span className="font-medium tabular">{formatBytes(totalUsage)}</span>
            </div>
          )}
        </Panel>

        <Panel className="md:col-span-2 xl:col-span-4" title={t("dash.recent_events")} action={<MoreLink to="/activity">{t("action.view_all")}</MoreLink>}>
          <EventList events={(data.events ?? []).slice(0, 6)} dense empty={t("events.empty")} />
        </Panel>
      </div>
    </div>
  )
}
