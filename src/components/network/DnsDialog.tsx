import { useState } from "react"
import { toast } from "sonner"
import { isUnicastIpv4 } from "../../../shared/network"
import type { WanSettings } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { Field } from "./parts"
import { keepWan } from "./WanDialog"

/** Popular resolvers, one click to fill both fields. */
const PRESETS: [string, string, string][] = [
  ["Cloudflare", "1.1.1.1", "1.0.0.1"],
  ["Google", "8.8.8.8", "8.8.4.4"],
  ["Quad9", "9.9.9.9", "149.112.112.112"],
  ["AdGuard", "94.140.14.14", "94.140.15.15"],
]

/** DNS servers the router itself uses on the Internet side (the connection type stays as it is). */
export function DnsDialog({ open, onOpenChange, wan }: { open: boolean; onOpenChange: (o: boolean) => void; wan: WanSettings }) {
  const { t } = useI18n()
  const isStatic = wan.dialType === "static_ip"
  const [auto, setAuto] = useState(isStatic ? false : wan.autoDns)
  const [dns1, setDns1] = useState(!isStatic && wan.autoDns ? "" : wan.dns1)
  const [dns2, setDns2] = useState(!isStatic && wan.autoDns ? "" : wan.dns2)
  const save = useRouterMutation(api.setWan, ["network"])

  const err = (v: string) => v.trim() && !isUnicastIpv4(v.trim()) && t("net.bad_dns")
  const valid = auto || (isUnicastIpv4(dns1.trim()) && (!dns2.trim() || isUnicastIpv4(dns2.trim())))
  const changed = auto !== (isStatic ? false : wan.autoDns) || (!auto && (dns1.trim() !== wan.dns1 || dns2.trim() !== wan.dns2))

  function submit() {
    save.mutate(keepWan(wan, { autoDns: auto, dns1: auto ? "" : dns1.trim(), dns2: auto ? "" : dns2.trim() }), {
      onSuccess: () => {
        toast.success(t("net.dns_saved"))
        onOpenChange(false)
      },
      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("net.dns_title")}</DialogTitle>
          <DialogDescription>{t("net.dns_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && changed && !save.isPending) submit()
          }}
        >
          {!isStatic && (
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">{t("net.auto_dns")}</div>
                <div className="text-xs text-muted-foreground">{t("net.auto_dns_hint")}</div>
              </div>
              <Switch checked={auto} onCheckedChange={setAuto} aria-label={t("net.auto_dns")} />
            </div>
          )}
          {!auto && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map(([name, a, b]) => (
                  <Button
                    key={name}
                    type="button"
                    size="sm"
                    variant={dns1 === a && dns2 === b ? "secondary" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => {
                      setDns1(a)
                      setDns2(b)
                    }}
                  >
                    {name}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="dns1" label={t("internet.dns1")} value={dns1} onChange={setDns1} error={err(dns1)} placeholder="1.1.1.1" maxLength={15} />
                <Field id="dns2" label={t("internet.dns2")} value={dns2} onChange={setDns2} error={err(dns2)} placeholder="1.0.0.1" maxLength={15} />
              </div>
            </>
          )}
          <p className="text-xs text-muted-foreground">{t("net.dns_devices_note")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending || !valid || !changed}>
              {save.isPending && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
