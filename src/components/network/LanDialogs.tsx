import { useState } from "react"
import { toast } from "sonner"
import { LAN_MASKS, dhcpProblem, hostRange, isIpv4, isUnicastIpv4, lanProblem } from "../../../shared/network"
import type { DhcpSettings, LanSettings } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, isKey, useI18n, type TFn } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { Field } from "./parts"

const KEYS = ["network"]
const problemText = (t: TFn, key: string | null) => (key ? (isKey(`err.${key}`) ? t(`err.${key}` as never) : key) : null)

/** The router's own address on the home network. Changing it moves every device to a new network. */
export function LanDialog({ open, onOpenChange, lan }: { open: boolean; onOpenChange: (o: boolean) => void; lan: LanSettings }) {
  const { t } = useI18n()
  const [ip, setIp] = useState(lan.ip)
  const [mask, setMask] = useState(lan.mask)
  const [confirming, setConfirming] = useState(false)
  const save = useRouterMutation(api.setLan, KEYS)
  const masks = LAN_MASKS.includes(lan.mask) ? LAN_MASKS : [lan.mask, ...LAN_MASKS]

  const problem = isIpv4(ip.trim()) ? lanProblem({ ip: ip.trim(), mask }, lan) : ip.trim() ? "lan_bad_ip" : null
  const changed = ip.trim() !== lan.ip || mask !== lan.mask
  const valid = changed && !problem && isIpv4(ip.trim())

  function apply() {
    const next = ip.trim()
    save.mutate(
      { ip: next, mask },
      {
        onSuccess: () => {
          onOpenChange(false)
          toast.success(t("net.lan_saved", { ip: next }), { description: t("net.lan_saved_hint", { ip: next }), duration: Infinity })
        },
        onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
      },
    )
  }

  return (
    <>
      <Dialog open={open && !confirming} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("net.lan_title")}</DialogTitle>
            <DialogDescription>{t("net.lan_hint")}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) setConfirming(true)
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="lan-ip" label={t("internet.router_ip")} value={ip} onChange={setIp} error={problemText(t, problem)} placeholder="192.168.1.1" maxLength={15} />
              <div className="space-y-2">
                <Label>{t("internet.mask")}</Label>
                <Select value={mask} onValueChange={setMask}>
                  <SelectTrigger className="w-full font-mono" aria-label={t("internet.mask")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {masks.map((m) => (
                      <SelectItem key={m} value={m} className="font-mono">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="rounded-lg bg-warning/18 p-3 text-xs text-warning-ink">{t("net.lan_warn")}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("action.cancel")}
              </Button>
              <Button type="submit" disabled={!valid || save.isPending}>
                {save.isPending && <Spinner size="sm" />} {t("action.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmAction
        open={confirming}
        onOpenChange={(o) => {
          if (!o) setConfirming(false)
        }}
        destructive
        title={t("net.lan_confirm", { ip: ip.trim() })}
        description={
          <>
            <p>{t("net.lan_confirm_1")}</p>
            <p>{t("net.lan_confirm_2", { ip: ip.trim() })}</p>
          </>
        }
        confirm={t("net.lan_confirm_action")}
        onConfirm={() => {
          setConfirming(false)
          apply()
        }}
      />
    </>
  )
}

/** The address pool the router hands out and the DNS servers it gives the devices. */
export function DhcpDialog({ open, onOpenChange, dhcp, lan }: { open: boolean; onOpenChange: (o: boolean) => void; dhcp: DhcpSettings; lan: LanSettings }) {
  const { t } = useI18n()
  const [start, setStart] = useState(dhcp.start)
  const [end, setEnd] = useState(dhcp.end)
  const [dns1, setDns1] = useState(dhcp.dns1)
  const [dns2, setDns2] = useState(dhcp.dns2)
  const save = useRouterMutation(api.setDhcp, KEYS)
  const range = hostRange(lan.ip, lan.mask)

  const body = { start: start.trim(), end: end.trim(), dns1: dns1.trim(), dns2: dns2.trim() }
  const problem = dhcpProblem(body, lan)
  const poolProblem = problem && problem !== "dhcp_bad_dns" ? problem : null
  const dnsErr = (v: string) => v.trim() && !isUnicastIpv4(v.trim()) && t("net.bad_dns")
  const changed = body.start !== dhcp.start || body.end !== dhcp.end || body.dns1 !== dhcp.dns1 || body.dns2 !== dhcp.dns2
  const valid = changed && !problem

  function submit() {
    save.mutate(body, {
      onSuccess: () => {
        toast.success(t("net.dhcp_saved"), { description: t("net.dhcp_saved_hint") })
        onOpenChange(false)
      },
      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("net.dhcp_title")}</DialogTitle>
          <DialogDescription>{t("net.dhcp_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !save.isPending) submit()
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field id="dhcp-start" label={t("net.dhcp_start")} value={start} onChange={setStart} placeholder={range?.[0]} maxLength={15} />
            <Field id="dhcp-end" label={t("net.dhcp_end")} value={end} onChange={setEnd} placeholder={range?.[1]} maxLength={15} />
          </div>
          {poolProblem ? (
            <p className="-mt-2 text-xs text-critical-ink">{problemText(t, poolProblem)}</p>
          ) : (
            range && <p className="-mt-2 text-xs text-muted-foreground">{t("net.dhcp_range_hint", { from: range[0], to: range[1], router: lan.ip })}</p>
          )}
          <div className="space-y-3 rounded-lg border p-3">
            <div>
              <div className="text-sm font-medium">{t("net.dhcp_dns")}</div>
              <div className="text-xs text-muted-foreground">{t("net.dhcp_dns_hint")}</div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="dhcp-dns1" label={t("internet.dns1")} value={dns1} onChange={setDns1} error={dnsErr(dns1)} placeholder={t("net.dns_router")} maxLength={15} />
              <Field
                id="dhcp-dns2"
                label={t("internet.dns2")}
                value={dns2}
                onChange={setDns2}
                error={dnsErr(dns2) || (!dns1.trim() && dns2.trim() ? t("net.dns2_needs_1") : false)}
                placeholder={t("net.dns_router")}
                maxLength={15}
              />
            </div>
          </div>
          {dhcp.leaseMinutes !== null && <p className="text-xs text-muted-foreground">{t("net.dhcp_lease", { n: dhcp.leaseMinutes })}</p>}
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
