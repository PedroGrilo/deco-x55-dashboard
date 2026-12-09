import { useState } from "react"
import { CalendarClock } from "lucide-react"
import { toast } from "sonner"
import type { AutoUpdateSettings, AutoUpdateUpdate, RebootSchedule, RebootScheduleUpdate } from "../../shared/types"
import { autoUpdateEnd } from "../../shared/maintenance"
import { minutesToTime, timeToMinutes } from "../../shared/wifi"
import { ApiError, api, useMaintenance, useRouterMutation, useTime } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { AccountForm } from "@/components/AccountForm"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"

const KEYS = ["maintenance"]

/** 0 = Monday … 6 = Sunday, in the dashboard's language (1 January 2024 was a Monday). */
const weekday = (d: number, locale: string) => new Date(2024, 0, 1 + d).toLocaleDateString(locale, { weekday: "long" })
const capitalized = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

function Section({ title, hint, checked, onChecked, disabled, children }: { title: string; hint: string; checked: boolean; onChecked: (v: boolean) => void; disabled: boolean; children?: React.ReactNode }) {
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{title}</div>
          <div className="text-xs text-muted-foreground">{hint}</div>
        </div>
        <Switch checked={checked} disabled={disabled} aria-label={title} onCheckedChange={onChecked} />
      </div>
      {children}
    </div>
  )
}

function SaveRow({ onCancel, disabled }: { onCancel: () => void; disabled: boolean }) {
  const { t } = useI18n()
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onCancel}>
        {t("action.cancel")}
      </Button>
      <Button type="submit" size="sm" disabled={disabled}>
        {t("action.save")}
      </Button>
    </div>
  )
}

/** The Deco reboots the whole network on its own, daily or on one day a week. */
function RebootSection({ cur }: { cur: RebootSchedule }) {
  const { t, locale } = useI18n()
  const save = useRouterMutation(api.setRebootSchedule, KEYS)
  const [form, setForm] = useState(cur)
  const [seen, setSeen] = useState(cur)
  if (JSON.stringify(seen) !== JSON.stringify(cur)) {
    setSeen(cur)
    setForm(cur)
  }
  const changed = JSON.stringify(form) !== JSON.stringify(cur)
  // Monthly can only be set from the Deco app; saving here replaces it with daily or weekly.
  const savable = form.repeat !== "monthly"
  const when = (s: RebootSchedule) =>
    s.repeat === "daily"
      ? t("maint.reboot_daily_at", { time: minutesToTime(s.time) })
      : s.repeat === "weekly"
        ? t("maint.reboot_weekly_at", { day: weekday(s.day, locale), time: minutesToTime(s.time) })
        : t("maint.reboot_monthly_at", { day: s.day, time: minutesToTime(s.time) })

  const apply = (u: RebootScheduleUpdate) =>
    save.mutate(u, {
      onSuccess: () => toast.success(u.enable ? t("maint.reboot_on", { when: when(u) }) : t("maint.reboot_off")),
      onError: (e) => {
        setForm(cur)
        toast.error(t("net.save_failed"), { description: errorText(t, e) })
      },
    })
  const asUpdate = (s: RebootSchedule, enable: boolean): RebootScheduleUpdate => ({
    enable,
    repeat: s.repeat === "daily" ? "daily" : "weekly",
    day: s.repeat === "monthly" ? 0 : s.day,
    time: s.time,
  })

  return (
    <Section
      title={t("maint.reboot")}
      hint={cur.enable ? when(cur) : t("maint.reboot_hint")}
      checked={form.enable}
      disabled={save.isPending}
      onChecked={(on) => {
        // Off applies straight away; on waits for the day and time.
        if (!on && cur.enable) apply(asUpdate(cur, false))
        else setForm({ ...form, enable: on })
      }}
    >
      {form.enable && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (savable && !save.isPending) apply(asUpdate(form, true))
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="reboot-repeat">{t("maint.repeat")}</Label>
              <Select value={form.repeat} onValueChange={(v) => setForm({ ...form, repeat: v as RebootSchedule["repeat"], day: form.repeat === "monthly" ? 0 : form.day })} disabled={save.isPending}>
                <SelectTrigger id="reboot-repeat" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">{t("maint.daily")}</SelectItem>
                  <SelectItem value="weekly">{t("maint.weekly")}</SelectItem>
                  {cur.repeat === "monthly" && <SelectItem value="monthly">{t("maint.monthly", { day: cur.day })}</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reboot-time">{t("maint.time")}</Label>
              <Input
                id="reboot-time"
                type="time"
                step={60}
                value={minutesToTime(form.time)}
                onChange={(e) => {
                  const m = timeToMinutes(e.target.value)
                  if (m !== null) setForm({ ...form, time: m })
                }}
                disabled={save.isPending}
                className="font-mono"
                required
              />
            </div>
          </div>
          {form.repeat === "weekly" && (
            <div className="space-y-2">
              <Label htmlFor="reboot-day">{t("maint.day")}</Label>
              <Select value={String(form.day)} onValueChange={(v) => setForm({ ...form, day: Number(v) })} disabled={save.isPending}>
                <SelectTrigger id="reboot-day" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {capitalized(weekday(d, locale))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {form.repeat === "monthly" && <p className="text-xs text-muted-foreground">{t("maint.monthly_hint")}</p>}
          {(changed || !cur.enable) && <SaveRow disabled={!savable || save.isPending} onCancel={() => setForm(cur)} />}
        </form>
      )}
    </Section>
  )
}

/** The Decos install new firmware on their own inside a two-hour window. */
function AutoUpdateSection({ cur }: { cur: AutoUpdateSettings }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setAutoUpdate, KEYS)
  const [form, setForm] = useState({ enable: cur.enable, start: cur.start })
  const [seen, setSeen] = useState(cur)
  if (JSON.stringify(seen) !== JSON.stringify(cur)) {
    setSeen(cur)
    setForm({ enable: cur.enable, start: cur.start })
  }
  const changed = form.enable !== cur.enable || form.start !== cur.start
  const label = (start: number, end = autoUpdateEnd(start)) => `${minutesToTime(start)}–${minutesToTime(end)}`
  // A window the router reports off the hour (set elsewhere) stays pickable as it is.
  const starts = Array.from({ length: 24 }, (_, h) => h * 60)
  if (!starts.includes(cur.start)) starts.push(cur.start)

  const apply = (u: AutoUpdateUpdate) =>
    save.mutate(u, {
      onSuccess: () => toast.success(u.enable ? t("maint.update_on", { window: label(u.start) }) : t("maint.update_off")),
      onError: (e) => {
        setForm({ enable: cur.enable, start: cur.start })
        toast.error(t("net.save_failed"), { description: errorText(t, e) })
      },
    })

  return (
    <Section
      title={t("maint.update")}
      hint={cur.enable ? t("maint.update_window", { window: label(cur.start, cur.end) }) : t("maint.update_hint")}
      checked={form.enable}
      disabled={save.isPending}
      onChecked={(on) => {
        if (!on && cur.enable) apply({ enable: false, start: cur.start % 60 === 0 ? cur.start : 180 })
        else setForm({ ...form, enable: on })
      }}
    >
      {form.enable && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!save.isPending && form.start % 60 === 0) apply({ enable: true, start: form.start })
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="update-window">{t("maint.window")}</Label>
            <Select value={String(form.start)} onValueChange={(v) => setForm({ ...form, start: Number(v) })} disabled={save.isPending}>
              <SelectTrigger id="update-window" className="w-full font-mono sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {starts.map((s) => (
                  <SelectItem key={s} value={String(s)} className="font-mono" disabled={s % 60 !== 0}>
                    {s === cur.start ? label(cur.start, cur.end) : label(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {changed && <SaveRow disabled={save.isPending || form.start % 60 !== 0} onCancel={() => setForm({ enable: cur.enable, start: cur.start })} />}
        </form>
      )}
    </Section>
  )
}

/** Reboot schedule and automatic firmware updates: both are kept and run by the Deco itself. */
export function MaintenanceCard() {
  const { t } = useI18n()
  const q = useMaintenance()
  const time = useTime()
  const accountError = q.error instanceof ApiError && (q.error.key === "tmp_auth_failed" || q.error.key === "tmp_account_required")
  const data = q.data
  const zone = time.data?.region ? time.data.region.replace(/_/g, " ") : null

  return (
    <SettingsCard icon={CalendarClock} title={t("maint.title")} extra={q.isFetching && !q.isPending && <Spinner size="sm" />}>
      {q.isPending ? (
        <Skeleton className="h-24" />
      ) : data?.status === "needs_account" || accountError ? (
        <AccountForm hint={t("maint.account_hint")} error={accountError ? q.error : undefined} onDone={() => {}} />
      ) : q.error ? (
        <p className="text-sm text-critical-ink">{errorText(t, q.error)}</p>
      ) : !data?.reboot && !data?.autoUpdate ? (
        <p className="text-sm text-muted-foreground">{t("maint.unavailable")}</p>
      ) : (
        <>
          <div className="divide-y">
            {data.reboot && <RebootSection cur={data.reboot} />}
            {data.autoUpdate && <AutoUpdateSection cur={data.autoUpdate} />}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{zone ? t("maint.router_time_zone", { zone }) : t("maint.router_time")}</p>
        </>
      )}
    </SettingsCard>
  )
}
