import { useState } from "react"
import { Check } from "lucide-react"
import { toast } from "sonner"
import { LIMIT_MIN, PROFILE_NAME_MAX, normalizeWebsite } from "../../../shared/parental"
import type { Client, ParentalInput, ParentalProfile } from "../../../shared/types"
import { errorText, useI18n } from "@/lib/i18n"
import { clientIcon } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Spinner } from "@/components/spinner"
import { TimeWindow } from "@/components/wifi/TimeWindow"
import { formatMinutes } from "./format"

/** Daily limits on offer, in minutes. */
const LIMITS = [LIMIT_MIN, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480]

function LimitRow({ id, label, value, onChange }: { id: string; label: string; value: number | null; onChange: (v: number | null) => void }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-9 items-center gap-3">
      <Switch id={id} checked={value !== null} onCheckedChange={(on) => onChange(on ? 120 : null)} />
      <Label htmlFor={id} className="flex-1 font-normal">
        {label}
      </Label>
      {value !== null ? (
        <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
          <SelectTrigger className="w-32" aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([...LIMITS, value])].sort((a, b) => a - b).map((m) => (
              <SelectItem key={m} value={String(m)}>
                {formatMinutes(m)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="text-sm text-muted-foreground">{t("parental.no_limit")}</span>
      )}
    </div>
  )
}

export function ProfileDialog({
  open,
  onOpenChange,
  profile,
  clients,
  takenBy,
  maxWebsites,
  save,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile?: ParentalProfile
  /** every device the dashboard knows, sorted */
  clients: Client[]
  /** MAC -> name of the other profile it already belongs to */
  takenBy: Map<string, string>
  maxWebsites: number
  save: (u: ParentalInput) => Promise<unknown>
}) {
  const { t } = useI18n()
  const [name, setName] = useState(profile?.name ?? "")
  const [selected, setSelected] = useState<string[]>(profile?.clients ?? [])
  const [filter, setFilter] = useState("")
  const [workday, setWorkday] = useState<number | null>(profile?.limits.workday ?? null)
  const [weekend, setWeekend] = useState<number | null>(profile?.limits.weekend ?? null)
  const [bedOn, setBedOn] = useState(!!profile?.bedtime)
  const [bed, setBed] = useState(profile?.bedtime ?? { start: 21 * 60 + 30, end: 7 * 60 })
  const [sites, setSites] = useState((profile?.websites ?? []).join("\n"))
  const [busy, setBusy] = useState(false)

  // Devices in the profile that the dashboard no longer knows stay listed by MAC.
  const known = new Set(clients.map((c) => c.mac))
  const rows: { mac: string; client?: Client }[] = [
    ...clients.map((c) => ({ mac: c.mac, client: c })),
    ...selected.filter((m) => !known.has(m)).map((mac) => ({ mac })),
  ]
  const q = filter.trim().toLowerCase()
  const shown = q ? rows.filter((r) => `${r.client?.name ?? ""} ${r.mac} ${r.client?.ip ?? ""}`.toLowerCase().includes(q)) : rows

  const siteLines = sites.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
  const badSite = siteLines.find((s) => !normalizeWebsite(s))
  const websites = [...new Set(siteLines.map(normalizeWebsite).filter((s): s is string => !!s))]
  const nameOk = name.trim().length > 0 && [...name.trim()].length <= PROFILE_NAME_MAX
  const bedOk = !bedOn || bed.start !== bed.end
  const valid = nameOk && bedOk && !badSite && websites.length <= maxWebsites

  const toggle = (mac: string) => setSelected((s) => (s.includes(mac) ? s.filter((m) => m !== mac) : [...s, mac]))

  async function submit() {
    setBusy(true)
    try {
      await save({ name: name.trim(), clients: selected, limits: { workday, weekend }, bedtime: bedOn ? bed : null, websites })
      toast.success(profile ? t("parental.saved") : t("parental.added"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("parental.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{profile ? t("parental.edit_title") : t("parental.add_title")}</DialogTitle>
          <DialogDescription>{t("parental.dialog_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && valid) submit()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="pc-name">{t("common.name")}</Label>
            <Input id="pc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("parental.name_placeholder")} maxLength={PROFILE_NAME_MAX} autoComplete="off" />
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="pc-filter">{t("parental.devices")}</Label>
              <span className="text-xs text-muted-foreground tabular-nums">{t("parental.n_selected", { n: selected.length })}</span>
            </div>
            <Input id="pc-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("parental.device_search")} autoComplete="off" />
            <div className="max-h-56 overflow-y-auto rounded-lg border">
              {shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("pf.no_devices")}</p>}
              {shown.map(({ mac, client }) => {
                const on = selected.includes(mac)
                const other = takenBy.get(mac)
                const Icon = clientIcon(client?.clientType ?? "", client?.wired)
                return (
                  <button
                    key={mac}
                    type="button"
                    disabled={!!other && !on}
                    onClick={() => toggle(mac)}
                    aria-pressed={on}
                    className={cn(
                      "flex w-full items-center gap-3 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50",
                      on && "bg-brand/8",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{client?.name ?? mac}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {other ? t("parental.in_profile", { name: other }) : client ? `${client.online ? client.ip || mac : t("common.offline")}` : mac}
                      </span>
                    </span>
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded border", on ? "border-brand bg-brand text-white" : "border-input")}>{on && <Check className="size-3.5" />}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">{t("parental.time_limit")}</legend>
            <LimitRow id="pc-wd" label={t("parental.workdays")} value={workday} onChange={setWorkday} />
            <LimitRow id="pc-we" label={t("parental.weekends")} value={weekend} onChange={setWeekend} />
          </fieldset>

          <fieldset className="space-y-3">
            <div className="flex items-center gap-3">
              <Switch id="pc-bed" checked={bedOn} onCheckedChange={setBedOn} />
              <Label htmlFor="pc-bed" className="flex-1">
                {t("parental.bedtime")}
              </Label>
            </div>
            {bedOn && <TimeWindow id="pc-bedtime" start={bed.start} end={bed.end} onChange={(start, end) => setBed({ start, end })} startLabel={t("parental.bed_from")} endLabel={t("parental.bed_to")} />}
            <p className="text-xs text-muted-foreground">{t("parental.bedtime_hint")}</p>
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="pc-sites">{t("parental.websites")}</Label>
            <Textarea id="pc-sites" value={sites} onChange={(e) => setSites(e.target.value)} placeholder={"tiktok.com\nroblox.com"} className="min-h-20 font-mono text-xs" spellCheck={false} />
            {badSite ? (
              <p className="text-xs text-critical-ink">{t("parental.bad_site", { site: badSite })}</p>
            ) : websites.length > maxWebsites ? (
              <p className="text-xs text-critical-ink">{t("parental.too_many_sites", { n: maxWebsites })}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("parental.websites_hint")}</p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !valid}>
              {busy && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
