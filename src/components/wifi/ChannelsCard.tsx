import { useState } from "react"
import { AudioWaveform } from "lucide-react"
import { toast } from "sonner"
import type { ChannelBand, ChannelSettings } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { bandLabel } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"

const KEYS = ["wifi-advanced"]
const AUTO = "auto"

type Draft = { width: string; channel: string }
const toDraft = (b: ChannelBand): Draft => ({
  width: b.width === null ? AUTO : String(b.width),
  channel: b.autoChannel || b.channel === null ? AUTO : String(b.channel),
})

function BandRow({ band }: { band: ChannelBand }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setChannel, KEYS)
  const [draft, setDraft] = useState(() => toDraft(band))
  const [seen, setSeen] = useState(band)
  const [confirm, setConfirm] = useState(false)
  if (JSON.stringify(seen) !== JSON.stringify(band)) {
    setSeen(band)
    setDraft(toDraft(band))
  }
  const current = toDraft(band)
  const changed = draft.width !== current.width || (band.canPickChannel && draft.channel !== current.channel)
  // With an automatic width the router uses its widest option.
  const option = draft.width === AUTO ? band.options[0] : band.options.find((o) => String(o.width) === draft.width)
  const name = bandLabel(t, band.band)

  const setWidth = (width: string) => {
    const opt = width === AUTO ? band.options[0] : band.options.find((o) => String(o.width) === width)
    // A channel the new width does not allow goes back to automatic.
    const keep = draft.channel !== AUTO && opt?.channels.includes(Number(draft.channel))
    setDraft({ width, channel: keep ? draft.channel : AUTO })
  }

  const apply = () =>
    save.mutate(
      {
        band: band.band,
        width: draft.width === AUTO ? null : Number(draft.width),
        channel: band.canPickChannel && draft.channel !== AUTO ? Number(draft.channel) : null,
      },
      {
        onSuccess: (r) =>
          toast.success(t("wadv.ch_saved", { band: name }), { description: r.countdown > 0 ? t("wadv.ch_countdown", { s: r.countdown }) : undefined }),
        onError: (e) => {
          setDraft(current)
          toast.error(t("net.save_failed"), { description: errorText(t, e) })
        },
      },
    )

  const summary = [
    band.channel ? t("wifi.channel", { n: band.channel }) : null,
    band.width ? `${band.width} MHz` : null,
    band.autoChannel ? t("wadv.ch_auto_short") : null,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="space-y-3 py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-sm font-medium">{name}</div>
        <div className="text-xs text-muted-foreground">{summary}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={draft.width} onValueChange={setWidth} disabled={save.isPending}>
          <SelectTrigger className="w-full" aria-label={t("wadv.ch_width_of", { band: name })}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {band.canAutoWidth && <SelectItem value={AUTO}>{t("wadv.ch_width_auto")}</SelectItem>}
            {band.options.map((o) => (
              <SelectItem key={o.width} value={String(o.width)}>
                {o.width} MHz
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {band.canPickChannel ? (
          <Select value={draft.channel} onValueChange={(channel) => setDraft({ ...draft, channel })} disabled={save.isPending}>
            <SelectTrigger className="w-full" aria-label={t("wadv.ch_channel_of", { band: name })}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTO}>{t("wadv.ch_channel_auto")}</SelectItem>
              {(option?.channels ?? []).map((c) => (
                <SelectItem key={c} value={String(c)}>
                  {t("wifi.channel", { n: c })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="self-center text-xs text-muted-foreground">{t("wadv.ch_width_only")}</p>
        )}
      </div>
      {changed && (
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setDraft(current)} disabled={save.isPending}>
            {t("action.cancel")}
          </Button>
          <Button type="button" size="sm" onClick={() => setConfirm(true)} disabled={save.isPending}>
            {save.isPending && <Spinner size="sm" />} {t("action.save")}
          </Button>
        </div>
      )}
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title={t("wadv.ch_confirm", { band: name })}
        description={
          <>
            <p>{t("wadv.ch_warn_1")}</p>
            <p>{t("wadv.ch_warn_2")}</p>
          </>
        }
        confirm={t("wadv.ch_confirm_action")}
        onConfirm={() => {
          setConfirm(false)
          apply()
        }}
      />
    </div>
  )
}

/** Channel width (and, on firmwares that allow it, the channel) of each band, for the whole mesh. */
export function ChannelsCard({ channels }: { channels: ChannelSettings }) {
  const { t } = useI18n()
  return (
    <SettingsCard icon={AudioWaveform} title={t("wadv.channels")}>
      <p className="mb-4 text-sm text-muted-foreground">{t("wadv.channels_hint")}</p>
      <div className="divide-y">
        {channels.bands.map((b) => (
          <BandRow key={b.band} band={b} />
        ))}
      </div>
    </SettingsCard>
  )
}
