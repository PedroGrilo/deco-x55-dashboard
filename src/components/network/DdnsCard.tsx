import { useState } from "react"
import { Globe2, Pencil } from "lucide-react"
import { toast } from "sonner"
import { DDNS_INTERVALS, TP_DDNS_SUFFIX, parseDdnsUpdate } from "../../../shared/network"
import type { DdnsProvider, DdnsSettings, DdnsUpdate } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { Field, Row, SettingsCard } from "./parts"

const PROVIDERS: [DdnsProvider, string][] = [
  ["tp_link", "TP-Link DDNS"],
  ["no_ip", "No-IP"],
  ["dynamic", "DynDNS"],
]
const providerName = (p: string) => PROVIDERS.find(([k]) => k === p)?.[1] ?? p

function DdnsDialog({ open, onOpenChange, ddns }: { open: boolean; onOpenChange: (o: boolean) => void; ddns: DdnsSettings }) {
  const { t } = useI18n()
  const [enable, setEnable] = useState(ddns.enable || !ddns.provider)
  const [provider, setProvider] = useState<DdnsProvider>(ddns.provider || "tp_link")
  const [prefix, setPrefix] = useState(ddns.provider === "tp_link" ? ddns.domain.replace(TP_DDNS_SUFFIX, "") : "")
  const [host, setHost] = useState(ddns.provider && ddns.provider !== "tp_link" ? ddns.domain : "")
  const [user, setUser] = useState(ddns.username)
  const [pass, setPass] = useState("")
  const [hours, setHours] = useState(String(ddns.interval && DDNS_INTERVALS.includes(ddns.interval) ? ddns.interval : 24))
  const [wanBinding, setWanBinding] = useState(ddns.wanBinding)
  const save = useRouterMutation(api.setDdns, ["network"])

  const tp = provider === "tp_link"
  const keepPass = ddns.password && ddns.provider === provider
  const body: DdnsUpdate = enable
    ? {
        enable,
        provider,
        domain: tp ? prefix.trim() : host.trim(),
        ...(tp ? {} : { username: user, ...(pass ? { password: pass } : {}), interval: Number(hours), ...(provider === "no_ip" ? { wanBinding } : {}) }),
      }
    : { enable: false }
  const parsed = parseDdnsUpdate(body as unknown as Record<string, unknown>)
  const domainBad = enable && (tp ? prefix.trim() : host.trim()) && !parseDdnsUpdate({ ...body, username: "x", password: "x" } as unknown as Record<string, unknown>)
  const valid = !!parsed && (!enable || tp || !!pass || keepPass)

  function submit() {
    save.mutate(parsed!, {
      onSuccess: () => {
        toast.success(enable ? t("net.ddns_saved") : t("net.ddns_off"))
        onOpenChange(false)
      },
      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("net.ddns_title")}</DialogTitle>
          <DialogDescription>{t("net.ddns_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !save.isPending) submit()
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="text-sm font-medium">{t("net.ddns_enable")}</div>
            <Switch checked={enable} onCheckedChange={setEnable} aria-label={t("net.ddns_enable")} />
          </div>
          {enable && (
            <>
              <div className="space-y-2">
                <Label>{t("net.ddns_provider")}</Label>
                <Select value={provider} onValueChange={(v) => setProvider(v as DdnsProvider)}>
                  <SelectTrigger className="w-full" aria-label={t("net.ddns_provider")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDERS.map(([k, name]) => (
                      <SelectItem key={k} value={k}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {tp ? (
                <div className="space-y-2">
                  <Label htmlFor="ddns-prefix">{t("net.ddns_domain")}</Label>
                  <div className="flex items-center gap-2">
                    <Input id="ddns-prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} className="font-mono" placeholder="minhacasa" maxLength={63} autoComplete="off" spellCheck={false} />
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{TP_DDNS_SUFFIX}</span>
                  </div>
                  {domainBad ? <p className="text-xs text-critical-ink">{t("net.ddns_bad_domain")}</p> : <p className="text-xs text-muted-foreground">{t("net.ddns_tp_hint")}</p>}
                </div>
              ) : (
                <>
                  <Field id="ddns-host" label={t("net.ddns_host")} value={host} onChange={setHost} error={domainBad && t("net.ddns_bad_domain")} placeholder="minhacasa.ddns.net" maxLength={253} />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field id="ddns-user" label={t("net.ddns_user")} value={user} onChange={setUser} mono={false} maxLength={64} />
                    <Field
                      id="ddns-pass"
                      label={t("common.password")}
                      type="password"
                      value={pass}
                      onChange={setPass}
                      mono={false}
                      maxLength={64}
                      autoComplete="new-password"
                      placeholder={keepPass ? t("net.keep_password") : ""}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t("net.ddns_interval")}</Label>
                    <Select value={hours} onValueChange={setHours}>
                      <SelectTrigger className="w-48" aria-label={t("net.ddns_interval")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DDNS_INTERVALS.map((h) => (
                          <SelectItem key={h} value={String(h)}>
                            {h === -1 ? t("net.ddns_never") : t("net.ddns_hours", { n: h })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {provider === "no_ip" && (
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">{t("net.ddns_wan_binding")}</div>
                        <div className="text-xs text-muted-foreground">{t("net.ddns_wan_binding_hint")}</div>
                      </div>
                      <Switch checked={wanBinding} onCheckedChange={setWanBinding} aria-label={t("net.ddns_wan_binding")} />
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending || !valid}>
              {save.isPending && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DdnsCard({ ddns, disabled }: { ddns: DdnsSettings; disabled?: boolean }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const status =
    !ddns.enable ? null : ddns.status === "success" ? (
      <Badge variant="success">{t("net.ddns_ok")}</Badge>
    ) : ddns.status === "fail" ? (
      <Badge variant="critical">{t("net.ddns_fail")}</Badge>
    ) : ddns.status === "connecting" ? (
      <Badge variant="warning" className="gap-1.5">
        <Spinner size="sm" /> {t("net.ddns_connecting")}
      </Badge>
    ) : null

  return (
    <SettingsCard
      icon={Globe2}
      title="DDNS"
      extra={
        <>
          {status}
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> {t("action.edit")}
          </Button>
        </>
      }
    >
      {ddns.apChanged && <p className="mb-2 rounded-lg bg-warning/18 p-3 text-xs text-warning-ink">{t("net.ddns_ap_changed")}</p>}
      {ddns.enable ? (
        <>
          <Row label={t("net.ddns_provider")} value={providerName(ddns.provider)} mono={false} />
          <Row label={t("net.ddns_domain")} value={ddns.domain} />
          {ddns.provider !== "tp_link" && ddns.username && <Row label={t("net.ddns_user")} value={ddns.username} copy={false} />}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("net.ddns_none")}</p>
      )}
      {editing && <DdnsDialog open onOpenChange={setEditing} ddns={ddns} />}
    </SettingsCard>
  )
}
