import { useState } from "react"
import { CalendarClock } from "lucide-react"
import { toast } from "sonner"
import type { WifiScheduleSettings, WifiScheduleUpdate } from "../../../shared/types"
import { minutesToTime } from "../../../shared/wifi"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"
import { TimeWindow } from "./TimeWindow"

const KEYS = ["wifi-advanced"]

/** One daily window in which the Deco turns its Wi-Fi off (optionally keeping 2.4 GHz on). */
export function ScheduleCard({ schedule }: { schedule: WifiScheduleSettings }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setWifiSchedule, KEYS)
  const [draft, setDraft] = useState(schedule)
  const [confirm, setConfirm] = useState(false)
  // New values from the router replace the draft (after a save, or a change made elsewhere).
  const [seen, setSeen] = useState(schedule)
  if (JSON.stringify(seen) !== JSON.stringify(schedule)) {
    setSeen(schedule)
    setDraft(schedule)
  }
  const changed = draft.enable !== schedule.enable || (draft.enable && (draft.start !== schedule.start || draft.end !== schedule.end || draft.keep24 !== schedule.keep24))
  const valid = draft.start !== draft.end

  const apply = (u: WifiScheduleUpdate) =>
    save.mutate(u, {
      onSuccess: () =>
        toast.success(u.enable ? t("wadv.schedule_on", { start: minutesToTime(u.start!), end: minutesToTime(u.end!) }) : t("wadv.schedule_off"), {
          description: u.enable ? t("wadv.schedule_applied") : undefined,
        }),
      onError: (e) => {
        setDraft(schedule)
        toast.error(t("net.save_failed"), { description: errorText(t, e) })
      },
    })

  const submit = () => {
    if (!valid || save.isPending) return
    // Turning every band off also cuts the dashboard off over Wi-Fi: ask first.
    if (!draft.keep24) return setConfirm(true)
    apply({ enable: true, start: draft.start, end: draft.end, keep24: draft.keep24 })
  }

  return (
    <SettingsCard
      icon={CalendarClock}
      title={t("wadv.schedule")}
      extra={
        <>
          {save.isPending && <Spinner size="sm" />}
          <Switch
            checked={draft.enable}
            disabled={save.isPending}
            aria-label={t("wadv.schedule")}
            onCheckedChange={(v) => {
              setDraft({ ...draft, enable: v })
              // Off applies straight away; on waits for the times to be confirmed.
              if (!v && schedule.enable) apply({ enable: false })
            }}
          />
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("wadv.schedule_hint")}</p>
      {draft.enable && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <TimeWindow
            id="wifi-off"
            start={draft.start}
            end={draft.end}
            onChange={(start, end) => setDraft({ ...draft, start, end })}
            startLabel={t("wadv.off_from")}
            endLabel={t("wadv.on_at")}
            disabled={save.isPending}
          />
          <div className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{t("wadv.keep24")}</div>
              <div className="text-xs text-muted-foreground">{t("wadv.keep24_hint")}</div>
            </div>
            <Switch checked={draft.keep24} disabled={save.isPending} aria-label={t("wadv.keep24")} onCheckedChange={(v) => setDraft({ ...draft, keep24: v })} />
          </div>
          {(changed || !schedule.enable) && (
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setDraft(schedule)} disabled={save.isPending}>
                {t("action.cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={!valid || save.isPending}>
                {t("action.save")}
              </Button>
            </div>
          )}
        </form>
      )}
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        destructive
        title={t("wadv.schedule_confirm")}
        description={
          <>
            <p>{t("wadv.schedule_warn_1", { start: minutesToTime(draft.start), end: minutesToTime(draft.end) })}</p>
            <p>{t("wadv.schedule_warn_2")}</p>
          </>
        }
        confirm={t("wadv.schedule_confirm_action")}
        onConfirm={() => {
          setConfirm(false)
          apply({ enable: true, start: draft.start, end: draft.end, keep24: false })
        }}
      />
    </SettingsCard>
  )
}
