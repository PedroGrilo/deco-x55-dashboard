import { toast } from "sonner"
import type { GuestOptions as Options, GuestUpdate } from "../../../shared/types"
import { GUEST_DURATIONS } from "../../../shared/wifi"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n, type TFn } from "@/lib/i18n"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const KEYS = ["wifi-advanced"]

function durationLabel(t: TFn, s: number): string {
  if (s === -1) return t("wadv.guest_always")
  if (s === 0) return t("wadv.guest_idle")
  return s >= 86400 ? t("wadv.guest_days", { n: s / 86400 }) : t("wadv.guest_hours", { n: s / 3600 })
}

function remainingLabel(t: TFn, s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.ceil((s % 3600) / 60)
  return t("wadv.guest_remaining", { time: h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min` })
}

/** Extra guest-network options read over the app channel: what guests can reach and for how long. */
export function GuestOptions({ options }: { options: Options }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setGuest, KEYS)
  const pending = save.isPending ? save.variables : {}
  const apply = (u: GuestUpdate, success: string) =>
    save.mutate(u, {
      onSuccess: () => toast.success(success),
      onError: (e) => toast.error(t("wifi.rejected"), { description: errorText(t, e) }),
    })

  const localAccess = pending.localAccess ?? options.localAccess
  const seeEachOther = pending.seeEachOther ?? options.seeEachOther
  const duration = pending.duration ?? options.duration

  return (
    <>
      {localAccess !== null && (
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{t("wadv.guest_lan")}</div>
            <div className="text-xs text-muted-foreground">{t("wadv.guest_lan_hint")}</div>
          </div>
          <Switch
            checked={localAccess}
            disabled={save.isPending}
            aria-label={t("wadv.guest_lan")}
            onCheckedChange={(v) => apply({ localAccess: v }, t(v ? "wadv.guest_lan_on" : "wadv.guest_lan_off"))}
          />
        </div>
      )}
      {seeEachOther !== null && (
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{t("wadv.guest_peers")}</div>
            <div className="text-xs text-muted-foreground">{t("wadv.guest_peers_hint")}</div>
          </div>
          <Switch
            checked={seeEachOther}
            disabled={save.isPending}
            aria-label={t("wadv.guest_peers")}
            onCheckedChange={(v) => apply({ seeEachOther: v }, t(v ? "wadv.guest_peers_on" : "wadv.guest_peers_off"))}
          />
        </div>
      )}
      {duration !== null && (
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{t("wadv.guest_duration")}</div>
            <div className="text-xs text-muted-foreground">
              {options.remaining && options.duration !== null && options.duration > 0 ? remainingLabel(t, options.remaining) : t("wadv.guest_duration_hint")}
            </div>
          </div>
          <Select
            value={String(duration)}
            disabled={save.isPending}
            onValueChange={(v) => apply({ duration: Number(v) }, t("wadv.guest_duration_saved", { duration: durationLabel(t, Number(v)) }))}
          >
            <SelectTrigger className="w-44" aria-label={t("wadv.guest_duration")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {/* A value the app does not offer (set elsewhere) still shows. */}
              {[...GUEST_DURATIONS, ...(GUEST_DURATIONS.includes(duration) ? [] : [duration])].map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {durationLabel(t, s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  )
}
