import { useState } from "react"
import { Eye, EyeOff, Lightbulb, Pencil, QrCode, ShieldCheck, Users, Wifi } from "lucide-react"
import { toast } from "sonner"
import type { BandKey, IotNetwork, WifiBand, WifiUpdate } from "../../shared/types"
import { ApiError, useOverview, useWifiAdvanced, useWifiMutation } from "@/lib/api"
import { bandLabel } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { CopyButton } from "@/components/copy-button"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/spinner"
import { AccountForm } from "@/components/AccountForm"
import { ChannelsCard } from "@/components/wifi/ChannelsCard"
import { GuestOptions } from "@/components/wifi/GuestOptions"
import { LedCard } from "@/components/wifi/LedCard"
import { RadioCard } from "@/components/wifi/RadioCard"
import { SecurityDialog, securityLabel } from "@/components/wifi/SecurityDialog"
import { ScheduleCard } from "@/components/wifi/ScheduleCard"
import { WifiQrDialog } from "@/components/wifi/WifiQrDialog"

type Net = "host" | "guest" | "iot"
const utf8Length = (s: string) => new TextEncoder().encode(s).length

function useApply() {
  const m = useWifiMutation()
  const { t } = useI18n()
  return {
    pending: m.isPending,
    apply: (u: WifiUpdate, success: string) =>
      m.mutateAsync(u).then(
        () => {
          toast.success(success, { description: t("wifi.applied_hint") })
        },
        (err) => {
          toast.error(t("wifi.rejected"), { description: errorText(t, err) })
          throw err
        },
      ),
  }
}

function Secret({ value }: { value: string }) {
  const { t } = useI18n()
  const [show, setShow] = useState(false)
  return (
    <span className="inline-flex items-center gap-1">
      <span className="mr-1 font-mono text-sm">{show ? value || "—" : value ? "•".repeat(Math.min(value.length, 12)) : "—"}</span>
      {value && (
        <>
          <button onClick={() => setShow((s) => !s)} className="grid size-6 place-items-center rounded-md text-muted-foreground hover:text-foreground" aria-label={show ? t("wifi.hide_password") : t("wifi.show_password")}>
            {show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <CopyButton value={value} size="sm" className="size-6 text-muted-foreground hover:text-foreground" aria-label={t("action.copy")} />
        </>
      )}
    </span>
  )
}

/** Opens a QR code that joins the network. */
function QrButton({ ssid, password, hidden, security }: { ssid: string; password: string; hidden?: boolean; security?: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  if (!ssid) return null
  return (
    <>
      <button onClick={() => setOpen(true)} className="grid size-6 place-items-center rounded-md text-muted-foreground hover:text-foreground" aria-label={t("wifi.qr_show")} title={t("wifi.qr_show")}>
        <QrCode className="size-3.5" />
      </button>
      {open && <WifiQrDialog open onOpenChange={setOpen} ssid={ssid} password={password} hidden={hidden} security={security} />}
    </>
  )
}

function EditDialog({ net, current, open, onOpenChange }: { net: Net; current?: { ssid: string; password: string }; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n()
  const [ssid, setSsid] = useState(current?.ssid ?? "")
  const [password, setPassword] = useState(current?.password ?? "")
  const { apply, pending } = useApply()
  const ssidInvalid = !ssid.trim() || utf8Length(ssid) > 32
  const passwordChanged = password !== (current?.password ?? "")
  const passwordInvalid = passwordChanged && !/^[\x20-\x7e]{8,63}$/.test(password)

  async function save() {
    const u: WifiUpdate = { network: net }
    if (ssid !== current?.ssid) u.ssid = ssid
    if (passwordChanged) u.password = password
    if (u.ssid === undefined && u.password === undefined) return onOpenChange(false)
    await apply(u, t("wifi.updated")).then(
      () => onOpenChange(false),
      () => {},
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{net === "host" ? t("wifi.edit_main") : net === "iot" ? t("wifi.edit_iot") : t("wifi.edit_guest")}</DialogTitle>
          <DialogDescription>{t("wifi.edit_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!ssidInvalid && !passwordInvalid && !pending) save()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="ssid">{t("wifi.ssid")}</Label>
            <Input id="ssid" value={ssid} onChange={(e) => setSsid(e.target.value)} maxLength={32} aria-invalid={ssidInvalid} autoComplete="off" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw">{t("common.password")}</Label>
            <Input id="pw" value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" maxLength={63} aria-invalid={passwordInvalid} autoComplete="off" spellCheck={false} />
            {passwordInvalid && <p className="text-xs text-critical-ink">{t("wifi.password_min")}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={ssidInvalid || passwordInvalid || pending}>
              {pending && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function NetworkCard({ net, bands }: { net: Exclude<Net, "iot">; bands: WifiBand[] }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [editingSecurity, setEditingSecurity] = useState(false)
  const { apply, pending } = useApply()
  // Security mode and guest options come over the app channel; without it the card shows the basics.
  const adv = useWifiAdvanced().data
  const security = adv?.security[net] ?? null
  const guestOptions = net === "guest" ? (adv?.guest ?? null) : null
  const withNet = bands.filter((b) => (net === "host" ? b.host : b.guest))
  const first = net === "host" ? withNet[0]?.host : withNet[0]?.guest
  if (!first) return null
  const anyOn = withNet.some((b) => (net === "host" ? b.host : b.guest)?.enable)

  const toggleBand = (band: BandKey, enable: boolean) =>
    apply({ network: net, bands: [band], enable }, t(enable ? "wifi.band_on" : "wifi.band_off", { band: bandLabel(t, band) })).catch(() => {})

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start gap-3">
        <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", anyOn ? "bg-brand/14 text-brand" : "bg-muted text-muted-foreground")}>
          {net === "host" ? <Wifi className="size-5" /> : <Users className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <CardTitle className="flex min-w-0 items-center gap-2 text-base">
            <span className="truncate">{first.ssid || "—"}</span>
            <Badge variant={anyOn ? "success" : "secondary"} className="h-5">
              {anyOn ? t("wifi.active") : t("wifi.inactive")}
            </Badge>
          </CardTitle>
          <CardDescription>{net === "host" ? t("wifi.main") : t("wifi.guest")}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <Pencil className="size-3.5" /> {t("action.edit")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex min-h-10 items-center justify-between rounded-lg bg-muted/70 px-3 text-sm">
          <span className="text-muted-foreground">{t("common.password")}</span>
          <span className="inline-flex items-center gap-1">
            <Secret value={first.password} />
            <QrButton ssid={first.ssid} password={first.password} hidden={first.hidden} security={security?.mode} />
          </span>
        </div>
        {security && (
          <div className="flex min-h-10 items-center justify-between gap-3 rounded-lg bg-muted/70 px-3 text-sm">
            <span className="text-muted-foreground">{t("wadv.security")}</span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <span className="truncate">{securityLabel(t, security.mode)}</span>
              {security.modes.length > 0 && (
                <button
                  onClick={() => setEditingSecurity(true)}
                  className="grid size-6 place-items-center rounded-md text-muted-foreground hover:text-foreground"
                  aria-label={t("wadv.sec_change")}
                  title={t("wadv.sec_change")}
                >
                  <ShieldCheck className="size-3.5" />
                </button>
              )}
            </span>
          </div>
        )}
        {net === "guest" && (
          <div className="divide-y rounded-lg border">
            <div className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{t("wifi.guest_enable")}</div>
                <div className="text-xs text-muted-foreground">{t("wifi.guest_hint")}</div>
              </div>
              <Switch
                checked={anyOn}
                disabled={pending}
                aria-label={t("wifi.guest_enable")}
                onCheckedChange={(v) => apply({ network: "guest", enable: v }, t(v ? "wifi.guest_on" : "wifi.guest_off")).catch(() => {})}
              />
            </div>
            {guestOptions && <GuestOptions options={guestOptions} />}
          </div>
        )}
        {net === "host" && (
          <div className="divide-y rounded-lg border">
            {withNet.map((b) => (
              <div key={b.band} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{bandLabel(t, b.band)}</div>
                  <div className="text-xs text-muted-foreground">
                    {[
                      b.host.channel ? t("wifi.channel", { n: b.host.channel }) : b.backhaulChannel ? t("wifi.channel", { n: b.backhaulChannel }) : t("wifi.channel_auto"),
                      b.host.channelWidth,
                      b.host.mode,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                <Switch checked={b.host.enable} disabled={pending} aria-label={bandLabel(t, b.band)} onCheckedChange={(v) => toggleBand(b.band, v)} />
              </div>
            ))}
          </div>
        )}
      </CardContent>
      {editing && <EditDialog net={net} current={first} open={editing} onOpenChange={setEditing} />}
      {editingSecurity && security && <SecurityDialog network={net} security={security} open onOpenChange={setEditingSecurity} />}
    </Card>
  )
}

/** The Deco's smart-home network: 2.4 GHz by default, optionally also on 5 GHz. */
function IotCard({ iot }: { iot: IotNetwork }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const { apply, pending } = useApply()
  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start gap-3">
        <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", iot.enable ? "bg-brand/14 text-brand" : "bg-muted text-muted-foreground")}>
          <Lightbulb className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <CardTitle className="flex min-w-0 items-center gap-2 text-base">
            <span className="truncate">{iot.ssid || "—"}</span>
            <Badge variant={iot.enable ? "success" : "secondary"} className="h-5">
              {iot.enable ? t("wifi.active") : t("wifi.inactive")}
            </Badge>
          </CardTitle>
          <CardDescription>{t("wifi.iot")}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <Pencil className="size-3.5" /> {t("action.edit")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex min-h-10 items-center justify-between rounded-lg bg-muted/70 px-3 text-sm">
          <span className="text-muted-foreground">{t("common.password")}</span>
          <span className="inline-flex items-center gap-1">
            <Secret value={iot.password} />
            <QrButton ssid={iot.ssid} password={iot.password} />
          </span>
        </div>
        <div className="divide-y rounded-lg border">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{t("wifi.iot_enable")}</div>
              <div className="text-xs text-muted-foreground">{t("wifi.iot_hint")}</div>
            </div>
            <Switch
              checked={iot.enable}
              disabled={pending}
              aria-label={t("wifi.iot_enable")}
              onCheckedChange={(v) => apply({ network: "iot", enable: v }, t(v ? "wifi.iot_on" : "wifi.iot_off")).catch(() => {})}
            />
          </div>
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{t("wifi.iot_5g")}</div>
              <div className="text-xs text-muted-foreground">{t("wifi.iot_5g_hint")}</div>
            </div>
            <Switch
              checked={iot.enable5g}
              disabled={pending || !iot.enable}
              aria-label={t("wifi.iot_5g")}
              onCheckedChange={(v) => apply({ network: "iot", enable5g: v }, t(v ? "wifi.iot_5g_on" : "wifi.iot_5g_off")).catch(() => {})}
            />
          </div>
        </div>
      </CardContent>
      {editing && <EditDialog net="iot" current={iot} open={editing} onOpenChange={setEditing} />}
    </Card>
  )
}

/** Settings the Deco only changes over its local app channel (needs the TP-Link account e-mail). */
function Advanced() {
  const { t } = useI18n()
  const q = useWifiAdvanced()
  const accountError = q.error instanceof ApiError && (q.error.key === "tmp_auth_failed" || q.error.key === "tmp_account_required")
  const s = q.data
  return (
    <>
      <h2 className="pt-2 text-sm font-medium text-muted-foreground lg:col-span-2">{t("wadv.title")}</h2>
      {q.isPending ? (
        <>
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </>
      ) : s?.status === "needs_account" || accountError ? (
        <Card className="lg:col-span-2">
          <CardContent>
            <AccountForm hint={t("wadv.account_hint")} error={accountError ? q.error : undefined} onDone={() => {}} />
          </CardContent>
        </Card>
      ) : q.error ? (
        <p className="text-sm text-critical-ink lg:col-span-2">{t("wadv.read_failed", { error: errorText(t, q.error) })}</p>
      ) : !s?.schedule && !s?.led && !s?.fastRoaming && !s?.beamforming && !s?.channels?.bands.length ? (
        <p className="text-sm text-muted-foreground lg:col-span-2">{t("wadv.none")}</p>
      ) : (
        <>
          {s.schedule && <ScheduleCard schedule={s.schedule} />}
          {s.led && <LedCard led={s.led} />}
          {(s.fastRoaming || s.beamforming) && <RadioCard fastRoaming={s.fastRoaming} beamforming={s.beamforming} />}
          {!!s.channels?.bands.length && <ChannelsCard channels={s.channels} />}
        </>
      )}
    </>
  )
}

export default function WifiPage() {
  const { data, isPending } = useOverview()
  const { t } = useI18n()
  return (
    <div>
      <PageHeader title="Wi‑Fi" description={t("wifi.description")} />
      {isPending ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : !data?.wifi.length ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("wifi.none")}</CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <NetworkCard net="host" bands={data.wifi} />
          <NetworkCard net="guest" bands={data.wifi} />
          {data.iot && <IotCard iot={data.iot} />}
          <Advanced />
        </div>
      )}
    </div>
  )
}
