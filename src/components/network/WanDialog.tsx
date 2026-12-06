import { useState } from "react"
import { toast } from "sonner"
import { inSubnet, isUnicastIpv4, maskBits, parseVlanUpdate, parseWanUpdate } from "../../../shared/network"
import type { VlanSettings, WanDialType, WanSettings, WanUpdate } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { dialTypeLabel } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { Field } from "./parts"

const TYPES: WanDialType[] = ["dynamic_ip", "static_ip", "pppoe"]
const KEYS = ["network"]

/** Builds the update the DNS dialog sends: the connection stays as it is, only the DNS changes. */
export function keepWan(w: WanSettings, dns: { autoDns: boolean; dns1: string; dns2: string }): WanUpdate {
  const u: WanUpdate = { dialType: w.dialType as WanDialType, ...dns }
  if (w.dialType === "static_ip") Object.assign(u, { ip: w.ip, mask: w.mask, gateway: w.gateway, autoDns: false })
  if (w.dialType === "pppoe") u.pppoeUsername = w.pppoeUsername
  return u
}

/** The Internet connection: type (dynamic IP, static IP, PPPoE), DNS, MTU and the Internet VLAN. */
export function WanDialog({ open, onOpenChange, wan, vlan }: { open: boolean; onOpenChange: (o: boolean) => void; wan: WanSettings; vlan: VlanSettings | null }) {
  const { t } = useI18n()
  const known = TYPES.includes(wan.dialType as WanDialType)
  const [dialType, setDialType] = useState<WanDialType>(known ? (wan.dialType as WanDialType) : "dynamic_ip")
  const [ip, setIp] = useState(wan.dialType === "static_ip" ? wan.ip : "")
  const [mask, setMask] = useState(wan.dialType === "static_ip" ? wan.mask : "255.255.255.0")
  const [gateway, setGateway] = useState(wan.dialType === "static_ip" ? wan.gateway : "")
  const [autoDns, setAutoDns] = useState(wan.dialType === "static_ip" ? true : wan.autoDns)
  const [dns1, setDns1] = useState(wan.autoDns && wan.dialType !== "static_ip" ? "" : wan.dns1)
  const [dns2, setDns2] = useState(wan.autoDns && wan.dialType !== "static_ip" ? "" : wan.dns2)
  const [user, setUser] = useState(wan.pppoeUsername)
  const [pass, setPass] = useState("")
  const [mtu, setMtu] = useState(wan.mtu === null ? "" : String(wan.mtu))
  const [vlanOn, setVlanOn] = useState(vlan?.enable ?? false)
  const [vlanId, setVlanId] = useState(vlan?.id ? String(vlan.id) : "")
  const [vlanPrio, setVlanPrio] = useState(String(vlan?.priority ?? 0))
  const [busy, setBusy] = useState(false)
  const saveWan = useRouterMutation(api.setWan, KEYS)
  const saveVlan = useRouterMutation(api.setVlan, KEYS)

  const isStatic = dialType === "static_ip"
  const manualDns = isStatic || !autoDns
  const switching = dialType !== wan.dialType
  const needPass = dialType === "pppoe" && (switching || !wan.pppoePassword)
  const mtuMax = dialType === "pppoe" ? 1492 : 1500

  const body: WanUpdate = {
    dialType,
    autoDns: !manualDns,
    dns1: manualDns ? dns1.trim() : "",
    dns2: manualDns ? dns2.trim() : "",
    ...(isStatic ? { ip: ip.trim(), mask: mask.trim(), gateway: gateway.trim() } : {}),
    ...(wan.mtu !== null && mtu.trim() ? { mtu: Number(mtu) } : {}),
    ...(dialType === "pppoe" ? { pppoeUsername: user, ...(pass ? { pppoePassword: pass } : {}) } : {}),
  }
  const parsed = parseWanUpdate(body as unknown as Record<string, unknown>)
  const vlanBody = { enable: vlanOn, ...(vlanOn ? { id: Number(vlanId), priority: Number(vlanPrio) } : {}) }
  const vlanParsed = vlan ? parseVlanUpdate(vlanBody) : null

  const ipErr = isStatic && ip.trim() && !isUnicastIpv4(ip.trim()) && t("net.bad_ip")
  const maskErr = isStatic && mask.trim() && maskBits(mask.trim()) === null && t("net.bad_mask")
  const gwErr = isStatic && gateway.trim() && (!isUnicastIpv4(gateway.trim()) || (!ipErr && !maskErr && !inSubnet(gateway.trim(), ip.trim(), mask.trim()))) && t("net.bad_gateway")
  const dnsErr = (v: string) => v.trim() && !isUnicastIpv4(v.trim()) && t("net.bad_dns")
  const mtuErr = wan.mtu !== null && mtu.trim() && !(Number.isInteger(Number(mtu)) && Number(mtu) >= 576 && Number(mtu) <= mtuMax) && t("net.bad_mtu", { max: mtuMax })
  const vlanErr = vlan && vlanOn && vlanId.trim() && !vlanParsed && t("net.bad_vlan")

  const wanChanged =
    switching ||
    (isStatic && (ip.trim() !== wan.ip || mask.trim() !== wan.mask || gateway.trim() !== wan.gateway)) ||
    (!isStatic && autoDns !== wan.autoDns) ||
    (manualDns && (dns1.trim() !== wan.dns1 || dns2.trim() !== wan.dns2)) ||
    (dialType === "pppoe" && (user !== wan.pppoeUsername || !!pass)) ||
    (wan.mtu !== null && mtu.trim() !== String(wan.mtu))
  const vlanChanged = !!vlan && (vlanOn !== vlan.enable || (vlanOn && (Number(vlanId) !== vlan.id || Number(vlanPrio) !== vlan.priority)))
  const valid = (!wanChanged || (!!parsed && (!needPass || !!pass))) && (!vlanChanged || !!vlanParsed) && (wanChanged || vlanChanged)

  async function submit() {
    setBusy(true)
    try {
      if (vlanChanged) await saveVlan.mutateAsync(vlanParsed!)
      if (wanChanged) await saveWan.mutateAsync(parsed!)
      toast.success(t("net.wan_saved"), { description: t("net.wan_saved_hint") })
      onOpenChange(false)
    } catch (err) {
      toast.error(t("net.save_failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("net.wan_title")}</DialogTitle>
          <DialogDescription>{t("net.wan_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !busy) submit()
          }}
        >
          {!known && <p className="rounded-lg bg-warning/18 p-3 text-xs text-warning-ink">{t("net.wan_other_type", { type: dialTypeLabel(t, wan.dialType) })}</p>}
          <div className="space-y-2">
            <Label>{t("internet.dial_type")}</Label>
            <Select
              value={dialType}
              onValueChange={(v) => {
                setDialType(v as WanDialType)
                // PPPoE allows a smaller MTU: bring a value above its limit down to it.
                const max = v === "pppoe" ? 1492 : 1500
                if (Number(mtu) > max) setMtu(String(max))
              }}
            >
              <SelectTrigger className="w-full" aria-label={t("internet.dial_type")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((d) => (
                  <SelectItem key={d} value={d}>
                    {dialTypeLabel(t, d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isStatic && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="wan-ip" label={t("common.ip_address")} value={ip} onChange={setIp} error={ipErr} placeholder="85.240.10.20" maxLength={15} />
              <Field id="wan-mask" label={t("internet.mask")} value={mask} onChange={setMask} error={maskErr} placeholder="255.255.255.0" maxLength={15} />
              <Field id="wan-gw" label="Gateway" value={gateway} onChange={setGateway} error={gwErr} placeholder="85.240.10.1" maxLength={15} className="font-mono sm:col-span-2" />
            </div>
          )}

          {dialType === "pppoe" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="wan-user" label={t("net.pppoe_user")} value={user} onChange={setUser} mono={false} maxLength={128} autoComplete="off" />
              <Field
                id="wan-pass"
                label={t("common.password")}
                type="password"
                value={pass}
                onChange={setPass}
                mono={false}
                maxLength={128}
                autoComplete="new-password"
                placeholder={needPass ? "" : t("net.keep_password")}
                hint={needPass ? t("net.pppoe_pass_needed") : undefined}
              />
            </div>
          )}

          <div className="space-y-3 rounded-lg border p-3">
            {!isStatic && (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">{t("net.auto_dns")}</div>
                  <div className="text-xs text-muted-foreground">{t("net.auto_dns_hint")}</div>
                </div>
                <Switch checked={autoDns} onCheckedChange={setAutoDns} aria-label={t("net.auto_dns")} />
              </div>
            )}
            {manualDns && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="wan-dns1" label={t("internet.dns1")} value={dns1} onChange={setDns1} error={dnsErr(dns1)} placeholder="1.1.1.1" maxLength={15} />
                <Field id="wan-dns2" label={t("internet.dns2")} value={dns2} onChange={setDns2} error={dnsErr(dns2)} placeholder="1.0.0.1" maxLength={15} />
              </div>
            )}
          </div>

          {wan.mtu !== null && (
            <Field id="wan-mtu" label="MTU" value={mtu} onChange={setMtu} error={mtuErr} hint={t("net.mtu_hint", { max: mtuMax })} inputMode="numeric" maxLength={4} className="w-32 font-mono" />
          )}

          {vlan && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">{t("net.vlan")}</div>
                  <div className="text-xs text-muted-foreground">{t("net.vlan_hint")}</div>
                </div>
                <Switch checked={vlanOn} onCheckedChange={setVlanOn} aria-label={t("net.vlan")} />
              </div>
              {vlanOn && (
                <div className="grid grid-cols-2 gap-3">
                  <Field id="vlan-id" label={t("net.vlan_id")} value={vlanId} onChange={setVlanId} error={vlanErr} placeholder="100" inputMode="numeric" maxLength={4} />
                  <div className="space-y-2">
                    <Label>{t("net.vlan_priority")}</Label>
                    <Select value={vlanPrio} onValueChange={setVlanPrio}>
                      <SelectTrigger className="w-full" aria-label={t("net.vlan_priority")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((p) => (
                          <SelectItem key={p} value={String(p)}>
                            {String(p)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-warning-ink">{t("net.wan_warn")}</p>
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
