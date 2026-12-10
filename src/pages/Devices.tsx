import { useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpCircle, Pencil, Power, Router, StickyNote } from "lucide-react"
import { toast } from "sonner"
import type { DecoNode, LabelUpdate } from "../../shared/types"
import { api, useOverview, useOverviewMutation } from "@/lib/api"
import { bandLabel, formatRate, signalLabel } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { FirmwareCheckButton, FirmwarePanel } from "@/components/Firmware"
import { LabelDialog } from "@/components/LabelDialog"
import { NodeMenu, WiredAddCard } from "@/components/Mesh"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/spinner"
import { StatusDot } from "@/components/StatusDot"

export function RebootButton({ node, label, all }: { node?: DecoNode; label?: string; all?: boolean }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const name = node?.name ?? ""
  async function go() {
    setBusy(true)
    try {
      await api.reboot(node ? [node.mac] : undefined)
      toast.success(all ? t("reboot.started_all") : t("reboot.started_one", { name }), { description: t("reboot.started_hint") })
    } catch (err) {
      toast.error(t("reboot.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant={all ? "destructive" : "outline"} size="sm" disabled={busy}>
          {busy ? <Spinner size="sm" /> : <Power className="size-4" />}
          {label ?? t("reboot.action")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{all ? t("reboot.confirm_all") : t("reboot.confirm_one", { name })}</AlertDialogTitle>
          <AlertDialogDescription>{all || node?.role === "master" ? t("reboot.warn_all") : t("reboot.warn_one")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("action.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={go}>{t("reboot.action")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Row({ label, value, mono }: { label: string; value?: ReactNode; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={mono ? "min-w-0 truncate font-mono text-xs leading-5" : "min-w-0 truncate text-right"}>{value || "—"}</span>
    </div>
  )
}

export default function DevicesPage() {
  const { data, isPending } = useOverview()
  const { t } = useI18n()
  const name = (mac?: string) => data?.nodes.find((n) => n.mac === mac)?.name
  const master = data?.nodes.find((n) => n.role === "master")
  const [editing, setEditing] = useState<DecoNode | null>(null)
  const label = useOverviewMutation(({ mac, u }: { mac: string; u: LabelUpdate }) => api.labelNode(mac, u))

  return (
    <div>
      <PageHeader
        title={t("nav.devices")}
        description={t("devices.description")}
        actions={
          data && (
            <>
              <FirmwareCheckButton />
              {data.nodes.length > 1 && <RebootButton all label={t("reboot.all")} />}
            </>
          )
        }
      />
      {data && <FirmwarePanel nodes={data.nodes} />}
      {isPending ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {data?.nodes.map((n) => (
            <Card key={n.mac} className="gap-4">
              <CardHeader className="flex flex-row items-start gap-3">
                <div className={cn("grid size-12 shrink-0 place-items-center rounded-xl", n.role === "master" ? "bg-brand/14 text-brand" : "bg-muted")}>
                  <Router className="size-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold">{n.name}</span>
                    <Badge variant={n.role === "master" ? "brand" : "secondary"} className="h-5">
                      {n.role === "master" ? t("devices.main") : t("devices.satellite")}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <StatusDot status={n.online ? "ok" : "off"} />
                    {n.online ? t("common.connected") : t("common.disconnected")} · {n.model}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Button variant="outline" size="icon" className="size-8" aria-label={t("label.edit")} title={t("label.edit")} onClick={() => setEditing(n)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <RebootButton node={n} />
                  <NodeMenu node={n} />
                </div>
              </CardHeader>
              <CardContent className="divide-y">
                {n.note && (
                  <div className="flex gap-2 pb-3 text-sm whitespace-pre-wrap">
                    <StickyNote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">{n.note}</span>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2 py-3 text-center first:pt-0">
                  <div>
                    <div className="text-lg font-semibold tracking-tight">{n.clientCount}</div>
                    <div className="text-[11px] text-muted-foreground">{t("nav.clients")}</div>
                  </div>
                  <div>
                    <div className="flex items-center justify-center gap-1 text-sm font-medium">
                      <ArrowDown className="size-3 text-muted-foreground" />
                      {formatRate(n.downSpeed ?? 0)}
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">{t("common.download")}</div>
                  </div>
                  <div>
                    <div className="flex items-center justify-center gap-1 text-sm font-medium">
                      <ArrowUp className="size-3 text-muted-foreground" />
                      {formatRate(n.upSpeed ?? 0)}
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">{t("common.upload")}</div>
                  </div>
                </div>
                <div className="py-2">
                  <Row label={t("common.ip_address")} value={n.ip} mono />
                  <Row label="MAC" value={n.mac} mono />
                  {n.routerName && <Row label={t("label.router_name_field")} value={n.routerName} />}
                </div>
                <div className="py-2">
                  <Row label={t("devices.backhaul")} value={n.role === "master" ? t("devices.gateway_wan") : n.backhaul.map((b) => bandLabel(t, b)).join(" + ") || "—"} />
                  {n.role !== "master" && <Row label={t("devices.uplink")} value={name(n.parentMac) ?? master?.name} />}
                  {Object.entries(n.signal).map(([band, level]) => (
                    <Row key={band} label={t("devices.signal", { band: bandLabel(t, band) })} value={signalLabel(t, level)} />
                  ))}
                  <Row label="Internet" value={n.internetOnline ? t("common.online") : t("common.offline")} />
                </div>
                <div className="pt-2">
                  <Row label="Hardware" value={n.hardwareVersion} />
                  <Row label="Firmware" value={n.firmwareVersion} mono />
                  {n.newVersion !== undefined && (
                    <div className="mt-2 flex items-start gap-2 rounded-lg bg-brand/10 px-3 py-2 text-xs">
                      <ArrowUpCircle className="mt-px size-3.5 shrink-0 text-brand" />
                      <span>
                        <span className="font-medium">{t("devices.update_available")}</span>
                        {n.newVersion && <span className="font-mono text-muted-foreground"> · {n.newVersion}</span>}
                        <span className="block text-muted-foreground">{t("devices.update_hint")}</span>
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {data && <WiredAddCard />}
      {editing && (
        <LabelDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          name={editing.name}
          routerName={editing.routerName}
          note={editing.note}
          save={(u) => label.mutateAsync({ mac: editing.mac, u })}
        />
      )}
    </div>
  )
}
