import { useState, type ReactNode } from "react"
import { Activity, Globe, Network, Pencil, Server, Waypoints } from "lucide-react"
import { useOverview, useQos } from "@/lib/api"
import { dialTypeLabel, formatMs } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountForm } from "@/components/AccountForm"
import { LatencyChart } from "@/components/LatencyChart"
import { PageHeader } from "@/components/PageHeader"
import { PortForwarding } from "@/components/PortForwarding"
import { SpeedTestButton, SpeedTestPanel } from "@/components/SpeedTest"
import { QosCard } from "@/components/network/QosCard"
import { StatusDot } from "@/components/StatusDot"
import { DdnsCard } from "@/components/network/DdnsCard"
import { DnsDialog } from "@/components/network/DnsDialog"
import { Ipv6Dialog, useV6Label } from "@/components/network/Ipv6Dialog"
import { DhcpDialog, LanDialog } from "@/components/network/LanDialogs"
import { DmzCard, UpnpCard } from "@/components/network/NatCards"
import { Row, SettingsCard as Section, useNetworkSettings } from "@/components/network/parts"
import { WanDialog } from "@/components/network/WanDialog"

type Editing = "wan" | "dns" | "ipv6" | "lan" | "dhcp" | null

function EditButton({ onClick, disabled, label }: { onClick: () => void; disabled?: boolean; label?: string }) {
  const { t } = useI18n()
  return (
    <Button size="sm" variant="outline" disabled={disabled} onClick={onClick}>
      <Pencil className="size-3.5" /> {label ?? t("action.edit")}
    </Button>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="pt-2 text-sm font-medium text-muted-foreground lg:col-span-2">{children}</h2>
}

export default function InternetPage() {
  const { data, isPending } = useOverview()
  const net = useNetworkSettings()
  const qos = useQos()
  const { t } = useI18n()
  const v6Label = useV6Label()
  const [editing, setEditing] = useState<Editing>(null)
  const wan = data?.wan
  const s = net.data
  const ap = s?.mode?.mode === "AP"
  const probes = data?.latency?.targets ?? []
  const history = data?.latency?.history ?? []
  const answered = history.filter((h) => h.ms !== null)
  const avg = answered.length ? answered.reduce((sum, h) => sum + (h.ms ?? 0), 0) / answered.length : null
  const loss = history.length ? ((history.length - answered.length) / history.length) * 100 : null
  const clients = (data?.clients ?? []).filter((c) => c.online && c.ip && !c.ip.includes(":")).sort((a, b) => a.name.localeCompare(b.name))
  const close = (o: boolean) => !o && setEditing(null)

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
            <Section icon={Activity} title={t("internet.quality")} className="lg:col-span-2" extra={!ap && <SpeedTestButton />}>
              {!ap && <SpeedTestPanel />}
              <h3 className="mb-3 text-sm font-medium">{t("internet.latency")}</h3>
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

          {net.needsAccount && (
            <Card className="lg:col-span-2">
              <CardContent>
                <AccountForm hint={t("net.account_hint")} error={net.accountError ? net.error : undefined} onDone={() => {}} />
              </CardContent>
            </Card>
          )}
          {!net.needsAccount && net.error && <p className="text-sm text-critical-ink lg:col-span-2">{t("net.read_failed", { error: errorText(t, net.error) })}</p>}
          {ap && (
            <p className="flex items-start gap-2 rounded-lg bg-brand/10 p-3 text-sm lg:col-span-2">
              <Waypoints className="mt-0.5 size-4 shrink-0 text-brand" /> {t("net.ap_note")}
            </p>
          )}

          {!wan && !s?.wan ? (
            !ap && (
              <Card className="lg:col-span-2">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("internet.none")}</CardContent>
              </Card>
            )
          ) : (
            <>
              <Section
                icon={Globe}
                title="WAN"
                extra={
                  <>
                    {wan && (
                      <Badge variant={wan.connected ? "success" : "critical"} className="gap-1.5">
                        <StatusDot status={wan.connected ? "ok" : "bad"} className="size-1.5" />
                        {wan.connected ? t("common.connected") : t("common.disconnected")}
                      </Badge>
                    )}
                    {s?.wan && <EditButton onClick={() => setEditing("wan")} />}
                  </>
                }
              >
                <Row label={t("internet.dial_type")} value={dialTypeLabel(t, s?.wan?.dialType ?? wan?.dialType ?? "")} mono={false} />
                <Row label={t("common.ip_address")} value={wan?.ip ?? s?.wan?.ip} />
                <Row label={t("internet.mask")} value={wan?.mask ?? s?.wan?.mask} />
                <Row label="Gateway" value={wan?.gateway ?? s?.wan?.gateway} />
                {s?.wan?.dialType === "pppoe" && <Row label={t("net.pppoe_user")} value={s.wan.pppoeUsername} copy={false} />}
                {s?.vlan && <Row label={t("net.vlan")} value={s.vlan.enable ? `ID ${s.vlan.id ?? "—"}` : t("net.off")} mono={s.vlan.enable} copy={false} />}
                {s?.wan?.mtu != null && <Row label="MTU" value={String(s.wan.mtu)} copy={false} />}
                <Row label={t("internet.wan_mac")} value={wan?.mac} />
              </Section>
              <div className="space-y-4">
                <Section icon={Server} title="DNS" extra={s?.wan && s.wan.dialType !== "l2tp" && s.wan.dialType !== "pptp" && <EditButton onClick={() => setEditing("dns")} />}>
                  {s?.wan && <Row label={t("net.dns_source")} value={s.wan.dialType !== "static_ip" && s.wan.autoDns ? t("net.dns_auto") : t("net.dns_custom")} mono={false} />}
                  <Row label={t("internet.dns1")} value={wan?.dns1 || s?.wan?.dns1} />
                  <Row label={t("internet.dns2")} value={wan?.dns2 || s?.wan?.dns2} />
                </Section>
                {s?.ipv6 && (
                  <Section icon={Globe} title="IPv6" extra={<EditButton onClick={() => setEditing("ipv6")} />}>
                    <Row label={t("net.state")} value={s.ipv6.enable ? t("net.on") : t("net.off")} mono={false} />
                    {s.ipv6.enable && (
                      <>
                        <Row label={t("internet.dial_type")} value={v6Label("type", s.ipv6.dialType)} mono={false} />
                        {s.ipv6.wanIp && <Row label={t("net.v6_wan_ip")} value={s.ipv6.wanIp} />}
                        {s.ipv6.lanIp && <Row label={t("net.v6_lan_ip")} value={s.ipv6.lanPrefix ? `${s.ipv6.lanIp}/${s.ipv6.lanPrefix}` : s.ipv6.lanIp} />}
                      </>
                    )}
                  </Section>
                )}
              </div>
            </>
          )}

          {(wan || s?.lan) && (
            <Section
              icon={Network}
              title={t("internet.lan")}
              className="lg:col-span-2"
              extra={
                <>
                  {s?.dhcp && s.lan && <EditButton onClick={() => setEditing("dhcp")} label={t("net.edit_dhcp")} />}
                  {s?.lan && !ap && <EditButton onClick={() => setEditing("lan")} label={t("net.edit_lan")} />}
                </>
              }
            >
              <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
                <div>
                  <Row label={t("internet.router_ip")} value={s?.lan?.ip ?? wan?.lanIp} />
                  <Row label={t("internet.mask")} value={s?.lan?.mask ?? wan?.lanMask} />
                  <Row label={t("internet.lan_mac")} value={wan?.lanMac} />
                </div>
                {s?.dhcp && (
                  <div>
                    <Row label={t("net.dhcp_pool")} value={`${s.dhcp.start} – ${s.dhcp.end}`} copy={false} />
                    <Row label={t("net.dhcp_dns")} value={[s.dhcp.dns1, s.dhcp.dns2].filter(Boolean).join(", ") || t("net.dns_router")} mono={!!s.dhcp.dns1} copy={false} />
                    {s.dhcp.leaseMinutes !== null && <Row label={t("net.dhcp_lease_label")} value={t("net.minutes", { n: s.dhcp.leaseMinutes })} mono={false} />}
                  </div>
                )}
              </div>
            </Section>
          )}

          {!ap && qos.data?.status === "ready" && (qos.data.mode || qos.data.bandwidth) && (
            <QosCard qos={qos.data} clients={clients} className="lg:col-span-2" />
          )}

          {/* In access point mode the main router does NAT: nothing here applies to the Deco. */}
          {!ap && (
            <>
              <Heading>{t("net.from_internet")}</Heading>
              <PortForwarding className="lg:col-span-2" />
            </>
          )}
          {s?.dmz && <DmzCard dmz={s.dmz} lan={s.lan} clients={clients} />}
          {s?.upnp && <UpnpCard upnp={s.upnp} />}
          {s?.ddns && <DdnsCard ddns={s.ddns} />}
          {net.isPending && !net.needsAccount && (
            <>
              <Skeleton className="h-32 rounded-2xl" />
              <Skeleton className="h-32 rounded-2xl" />
            </>
          )}
        </div>
      )}

      {editing === "wan" && s?.wan && <WanDialog open onOpenChange={close} wan={s.wan} vlan={s.vlan} />}
      {editing === "dns" && s?.wan && <DnsDialog open onOpenChange={close} wan={s.wan} />}
      {editing === "ipv6" && s?.ipv6 && <Ipv6Dialog open onOpenChange={close} v6={s.ipv6} />}
      {editing === "lan" && s?.lan && <LanDialog open onOpenChange={close} lan={s.lan} />}
      {editing === "dhcp" && s?.dhcp && s.lan && <DhcpDialog open onOpenChange={close} dhcp={s.dhcp} lan={s.lan} />}
    </div>
  )
}
