import type { ReactNode } from "react"
import { Activity, Globe, Network, Server, type LucideIcon } from "lucide-react"
import { useOverview } from "@/lib/api"
import { dialTypeLabel, formatMs } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { CopyButton } from "@/components/copy-button"
import { LatencyChart } from "@/components/LatencyChart"
import { PageHeader } from "@/components/PageHeader"
import { PortForwarding } from "@/components/PortForwarding"
import { StatusDot } from "@/components/StatusDot"

function Row({ label, value, mono = true }: { label: string; value?: string; mono?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 border-b text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        <span className={mono ? "font-mono text-xs" : ""}>{value || "—"}</span>
        {mono && value && <CopyButton value={value} size="sm" className="size-6 text-muted-foreground hover:text-foreground" aria-label={t("action.copy")} />}
      </span>
    </div>
  )
}

function Section({ icon: Icon, title, children, extra, className }: { icon: LucideIcon; title: string; children: ReactNode; extra?: ReactNode; className?: string }) {
  return (
    <Card className={`gap-3 ${className ?? ""}`}>
      <CardHeader className="flex flex-row items-center gap-2">
        <Icon className="size-4 text-muted-foreground" />
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {extra && <div className="ml-auto">{extra}</div>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default function InternetPage() {
  const { data, isPending } = useOverview()
  const { t } = useI18n()
  const wan = data?.wan
  const probes = data?.latency?.targets ?? []
  const history = data?.latency?.history ?? []
  const answered = history.filter((h) => h.ms !== null)
  const avg = answered.length ? answered.reduce((s, h) => s + (h.ms ?? 0), 0) / answered.length : null
  const loss = history.length ? ((history.length - answered.length) / history.length) * 100 : null

  return (
    <div>
      <PageHeader title={t("nav.internet")} description={t("internet.description")} />
      {isPending ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {data?.latency && (
            <Section icon={Activity} title={t("internet.quality")} className="lg:col-span-2">
              <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                {probes.map((p) => (
                  <div key={p.host}>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <StatusDot status={p.ms === null ? "bad" : "ok"} className="size-1.5" />
                      <span className="font-mono">{p.host.replace(/:443$/, "")}</span>
                    </div>
                    <div className="mt-0.5 text-xl font-semibold tracking-tight">{p.ms === null ? t("internet.no_reply") : formatMs(p.ms)}</div>
                  </div>
                ))}
                <div>
                  <div className="text-xs text-muted-foreground">{t("internet.average")}</div>
                  <div className="mt-0.5 text-xl font-semibold tracking-tight">{formatMs(avg)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("internet.failed_probes")}</div>
                  <div className="mt-0.5 text-xl font-semibold tracking-tight">{loss === null ? "—" : `${loss.toFixed(loss > 0 && loss < 10 ? 1 : 0)}%`}</div>
                </div>
              </div>
              <LatencyChart history={history} height={220} />
              <p className="mt-2 text-xs text-muted-foreground">{t("internet.latency_note")}</p>
            </Section>
          )}
          {!wan ? (
            <Card className="lg:col-span-2">
              <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("internet.none")}</CardContent>
            </Card>
          ) : (
            <>
              <Section
                icon={Globe}
                title="WAN"
                extra={
                  <Badge variant={wan.connected ? "success" : "critical"} className="gap-1.5">
                    <StatusDot status={wan.connected ? "ok" : "bad"} className="size-1.5" />
                    {wan.connected ? t("common.connected") : t("common.disconnected")}
                  </Badge>
                }
              >
                <Row label={t("internet.dial_type")} value={dialTypeLabel(t, wan.dialType)} mono={false} />
                <Row label={t("common.ip_address")} value={wan.ip} />
                <Row label={t("internet.mask")} value={wan.mask} />
                <Row label="Gateway" value={wan.gateway} />
                <Row label={t("internet.wan_mac")} value={wan.mac} />
              </Section>
              <div className="space-y-4">
                <Section icon={Server} title="DNS">
                  <Row label={t("internet.dns1")} value={wan.dns1} />
                  <Row label={t("internet.dns2")} value={wan.dns2} />
                </Section>
                <Section icon={Network} title={t("internet.lan")}>
                  <Row label={t("internet.router_ip")} value={wan.lanIp} />
                  <Row label={t("internet.mask")} value={wan.lanMask} />
                  <Row label={t("internet.lan_mac")} value={wan.lanMac} />
                </Section>
              </div>
            </>
          )}
          <PortForwarding className="lg:col-span-2" />
        </div>
      )}
    </div>
  )
}
