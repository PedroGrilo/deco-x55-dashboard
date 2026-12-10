import { useEffect, useState } from "react"
import { Bell, Send } from "lucide-react"
import { toast } from "sonner"
import { NOTIFY_URL_MAX, parseNotifyUpdate } from "../../shared/notify"
import type { NotifyResult, NotifySettings, NotifyUpdate } from "../../shared/types"
import { api, useNotify } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"

/** 0 = Monday … 6 = Sunday (1 January 2024 was a Monday). */
const weekday = (d: number, locale: string) => {
  const s = new Date(2024, 0, 1 + d).toLocaleDateString(locale, { weekday: "long" })
  return s.charAt(0).toLocaleUpperCase() + s.slice(1)
}

const CHANNEL_KEY = { ntfy: "notify.ntfy", telegram: "notify.telegram", webhook: "notify.webhook" } as const

interface Form {
  ntfyOn: boolean
  ntfyUrl: string
  ntfyToken: string
  tgOn: boolean
  tgChat: string
  tgToken: string
  hookOn: boolean
  hookUrl: string
  events: NotifySettings["events"]
  report: NotifySettings["report"]
}

const formOf = (s: NotifySettings): Form => ({
  ntfyOn: !!s.ntfy,
  ntfyUrl: s.ntfy?.url ?? "",
  ntfyToken: "",
  tgOn: !!s.telegram,
  tgChat: s.telegram?.chatId ?? "",
  tgToken: "",
  hookOn: !!s.webhook,
  hookUrl: s.webhook?.url ?? "",
  events: s.events,
  report: s.report,
})

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3">
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  )
}

function Field({ id, label, children, hint }: { id: string; label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Alerts to ntfy, Telegram or a webhook, and a weekly summary, sent by the dashboard server. */
export function NotificationsCard() {
  const { t, lang, locale } = useI18n()
  const qc = useQueryClient()
  const { data, isPending, error } = useNotify()
  const [f, setF] = useState<Form | null>(null)
  const [busy, setBusy] = useState<"save" | "test" | "report" | null>(null)
  useEffect(() => {
    if (data && !f) setF(formOf(data))
  }, [data, f])

  if (isPending || !f) {
    return (
      <SettingsCard icon={Bell} title={t("notify.title")}>
        {error ? <p className="text-sm text-critical-ink">{errorText(t, error)}</p> : <Skeleton className="h-40" />}
      </SettingsCard>
    )
  }
  const set = (p: Partial<Form>) => setF({ ...f, ...p })

  const update: NotifyUpdate = {
    ntfy: f.ntfyOn ? { url: f.ntfyUrl.trim(), ...(f.ntfyToken ? { token: f.ntfyToken.trim() } : {}) } : null,
    telegram: f.tgOn ? { chatId: f.tgChat.trim(), ...(f.tgToken ? { token: f.tgToken.trim() } : {}) } : null,
    webhook: f.hookOn ? { url: f.hookUrl.trim() } : null,
    events: f.events,
    report: f.report,
    lang,
  }
  const missingTgToken = f.tgOn && !f.tgToken && !data?.telegram?.hasToken
  const valid = !!parseNotifyUpdate(update as Record<string, unknown>) && !missingTgToken
  const anyChannel = f.ntfyOn || f.tgOn || f.hookOn
  const saved = !!data && (!!data.ntfy || !!data.telegram || !!data.webhook)

  async function save(quiet = false) {
    const next = await api.setNotify(update)
    qc.setQueryData(["notify"], next)
    setF({ ...formOf(next) })
    if (!quiet) toast.success(t("notify.saved"))
  }

  function report(results: NotifyResult[], ok: string) {
    const failed = results.filter((r) => !r.ok)
    if (!results.length) toast.error(t("notify.no_channel"))
    else if (!failed.length) toast.success(ok)
    else toast.error(t("notify.test_fail"), { description: failed.map((r) => `${t(CHANNEL_KEY[r.channel])}: ${r.error ?? "?"}`).join("\n") })
  }

  async function run(kind: "save" | "test" | "report") {
    setBusy(kind)
    try {
      if (kind === "save") await save()
      else {
        await save(true)
        const r = kind === "test" ? await api.testNotify() : await api.sendReport()
        report(r.results, t(kind === "test" ? "notify.test_ok" : "notify.report_sent"))
      }
    } catch (err) {
      toast.error(t("notify.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(null)
    }
  }

  const keep = t("notify.token_keep")
  return (
    <SettingsCard icon={Bell} title={t("notify.title")}>
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">{t("notify.hint")}</p>

        <div className="space-y-4">
          <Toggle id="n-ntfy" label={t("notify.ntfy")} hint={t("notify.ntfy_hint")} checked={f.ntfyOn} onChange={(v) => set({ ntfyOn: v })} />
          {f.ntfyOn && (
            <div className="grid gap-3 pl-12 sm:grid-cols-2">
              <Field id="n-ntfy-url" label={t("notify.ntfy_url")}>
                <Input id="n-ntfy-url" value={f.ntfyUrl} onChange={(e) => set({ ntfyUrl: e.target.value })} placeholder="https://ntfy.sh/a-minha-rede" maxLength={NOTIFY_URL_MAX} autoComplete="off" />
              </Field>
              <Field id="n-ntfy-token" label={`${t("notify.ntfy_token")} (${t("notify.optional")})`}>
                <Input id="n-ntfy-token" type="password" value={f.ntfyToken} onChange={(e) => set({ ntfyToken: e.target.value })} placeholder={data?.ntfy?.hasToken ? keep : "tk_…"} autoComplete="new-password" />
              </Field>
            </div>
          )}

          <Toggle id="n-tg" label={t("notify.telegram")} hint={t("notify.telegram_hint")} checked={f.tgOn} onChange={(v) => set({ tgOn: v })} />
          {f.tgOn && (
            <div className="grid gap-3 pl-12 sm:grid-cols-2">
              <Field id="n-tg-token" label={t("notify.telegram_token")}>
                <Input id="n-tg-token" type="password" value={f.tgToken} onChange={(e) => set({ tgToken: e.target.value })} placeholder={data?.telegram?.hasToken ? keep : "123456789:AA…"} autoComplete="new-password" />
              </Field>
              <Field id="n-tg-chat" label={t("notify.telegram_chat")}>
                <Input id="n-tg-chat" value={f.tgChat} onChange={(e) => set({ tgChat: e.target.value })} placeholder="123456789" autoComplete="off" />
              </Field>
            </div>
          )}

          <Toggle id="n-hook" label={t("notify.webhook")} hint={t("notify.webhook_hint")} checked={f.hookOn} onChange={(v) => set({ hookOn: v })} />
          {f.hookOn && (
            <div className="pl-12">
              <Field id="n-hook-url" label={t("notify.webhook_url")}>
                <Input id="n-hook-url" value={f.hookUrl} onChange={(e) => set({ hookUrl: e.target.value })} placeholder="https://homeassistant.local/api/webhook/deco" maxLength={NOTIFY_URL_MAX} autoComplete="off" />
              </Field>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t pt-4">
          <div className="text-sm font-medium">{t("notify.what")}</div>
          <Toggle id="n-new" label={t("notify.new_device")} hint={t("notify.new_device_hint")} checked={f.events.newDevice} onChange={(v) => set({ events: { ...f.events, newDevice: v } })} />
          <Toggle id="n-node" label={t("notify.node_down")} hint={t("notify.node_down_hint")} checked={f.events.nodeDown} onChange={(v) => set({ events: { ...f.events, nodeDown: v } })} />
          <Toggle id="n-wan" label={t("notify.wan_down")} hint={t("notify.wan_down_hint")} checked={f.events.wanDown} onChange={(v) => set({ events: { ...f.events, wanDown: v } })} />
          <Toggle id="n-report" label={t("notify.report")} hint={t("notify.report_hint")} checked={f.report.enable} onChange={(v) => set({ report: { ...f.report, enable: v } })} />
          {f.report.enable && (
            <div className="flex flex-wrap items-center gap-2 pl-12">
              <Select value={String(f.report.day)} onValueChange={(v) => set({ report: { ...f.report, day: Number(v) } })}>
                <SelectTrigger className="w-40" aria-label={t("maint.day")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {weekday(d, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={String(f.report.hour)} onValueChange={(v) => set({ report: { ...f.report, hour: Number(v) } })}>
                <SelectTrigger className="w-24" aria-label={t("notify.hour")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 24 }, (_, h) => (
                    <SelectItem key={h} value={String(h)}>
                      {String(h).padStart(2, "0")}:00
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">{t("notify.tz", { tz: data?.timeZone ?? "" })}</span>
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground">{t(data?.unattended ? "notify.unattended_on" : "notify.unattended_off")}</p>

        <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button variant="outline" size="sm" disabled={!!busy || !valid || !anyChannel} onClick={() => run("report")}>
            {busy === "report" && <Spinner size="sm" />} {t("notify.report_now")}
          </Button>
          <Button variant="outline" size="sm" disabled={!!busy || !valid || !anyChannel} onClick={() => run("test")}>
            {busy === "test" ? <Spinner size="sm" /> : <Send className="size-3.5" />} {t("notify.test")}
          </Button>
          <Button size="sm" disabled={!!busy || !valid || (!anyChannel && !saved)} onClick={() => run("save")}>
            {busy === "save" && <Spinner size="sm" />} {t("action.save")}
          </Button>
        </div>
      </div>
    </SettingsCard>
  )
}
