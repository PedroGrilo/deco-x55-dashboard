import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { isIpv6, parseIpv6Update } from "../../../shared/network"
import type { Ipv6AddrType, Ipv6DialType, Ipv6LanAssign, Ipv6Settings, Ipv6Update } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, isKey, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { Field } from "./parts"

const TYPES: Ipv6DialType[] = ["dynamic_ipv6", "pppoev6", "6to4", "bridge"]
const ADDR: Ipv6AddrType[] = ["auto", "stateful", "stateless", "non_address"]
const LAN: Ipv6LanAssign[] = ["slaac", "dhcpv6", "rdnss", "nd_proxy"]

/** "v6.<kind>.<value>" label, or the raw value when there is none. */
export function useV6Label() {
  const { t } = useI18n()
  return (kind: "type" | "addr" | "lan", v: string) => {
    const k = `v6.${kind}.${v}`
    return isKey(k) ? t(k) : v
  }
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

function Pick<T extends string>({ label, value, values, onChange, render }: { label: string; value: T; values: T[]; onChange: (v: T) => void; render: (v: T) => string }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {values.map((v) => (
            <SelectItem key={v} value={v}>
              {render(v)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function Ipv6Dialog({ open, onOpenChange, v6 }: { open: boolean; onOpenChange: (o: boolean) => void; v6: Ipv6Settings }) {
  const { t } = useI18n()
  const label = useV6Label()
  const known = TYPES.includes(v6.dialType as Ipv6DialType)
  const [enable, setEnable] = useState(v6.enable)
  const [dialType, setDialType] = useState<Ipv6DialType>(known ? (v6.dialType as Ipv6DialType) : "dynamic_ipv6")
  const [addrType, setAddrType] = useState<Ipv6AddrType>(ADDR.includes(v6.addrType as Ipv6AddrType) ? (v6.addrType as Ipv6AddrType) : "auto")
  const [lanAssign, setLanAssign] = useState<Ipv6LanAssign>(LAN.includes(v6.lanAssign as Ipv6LanAssign) ? (v6.lanAssign as Ipv6LanAssign) : "slaac")
  const [autoDns, setAutoDns] = useState(v6.autoDns)
  const [dns1, setDns1] = useState(v6.autoDns ? "" : v6.dns1)
  const [dns2, setDns2] = useState(v6.autoDns ? "" : v6.dns2)
  const [pd, setPd] = useState(v6.prefixDelegation)
  const [share, setShare] = useState(v6.shareIpv4)
  const [user, setUser] = useState(v6.pppoeUsername)
  const [pass, setPass] = useState("")
  const save = useRouterMutation(api.setIpv6, ["network"])

  const bridge = dialType === "bridge"
  const dynamicLike = dialType === "dynamic_ipv6" || dialType === "pppoev6"
  const ownPppoe = dialType === "pppoev6" && !share
  const needPass = ownPppoe && !v6.pppoePassword
  const body: Ipv6Update = enable
    ? {
        enable,
        dialType,
        ...(bridge
          ? {}
          : {
              autoDns,
              dns1: autoDns ? "" : dns1.trim(),
              dns2: autoDns ? "" : dns2.trim(),
              lanAssign,
              ...(dynamicLike ? { addrType, prefixDelegation: pd } : {}),
              ...(dialType === "pppoev6" ? { shareIpv4: share, ...(share ? {} : { pppoeUsername: user, ...(pass ? { pppoePassword: pass } : {}) }) } : {}),
            }),
      }
    : { enable: false }
  const parsed = parseIpv6Update(body as unknown as Record<string, unknown>)
  const valid = !!parsed && (!needPass || !!pass)
  const dnsErr = (v: string) => v.trim() && !isIpv6(v.trim()) && t("net.bad_dns6")

  function submit() {
    save.mutate(parsed!, {
      onSuccess: () => {
        toast.success(t("net.v6_saved"))
        onOpenChange(false)
      },
      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>IPv6</DialogTitle>
          <DialogDescription>{t("net.v6_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !save.isPending) submit()
          }}
        >
          <Toggle label={t("net.v6_enable")} checked={enable} onChange={setEnable} />
          {enable && (
            <>
              {!known && <p className="rounded-lg bg-warning/18 p-3 text-xs text-warning-ink">{t("net.wan_other_type", { type: label("type", v6.dialType) })}</p>}
              <Pick label={t("internet.dial_type")} value={dialType} values={TYPES} onChange={setDialType} render={(v) => label("type", v)} />
              {bridge && <p className="text-xs text-muted-foreground">{t("net.v6_bridge_hint")}</p>}
              {dynamicLike && (
                <div className="space-y-3 rounded-lg border p-3">
                  <Pick label={t("net.v6_addr")} value={addrType} values={ADDR} onChange={setAddrType} render={(v) => label("addr", v)} />
                  <Toggle label={t("net.v6_pd")} hint={t("net.v6_pd_hint")} checked={pd} onChange={setPd} />
                </div>
              )}
              {dialType === "pppoev6" && (
                <div className="space-y-3 rounded-lg border p-3">
                  <Toggle label={t("net.v6_share")} hint={t("net.v6_share_hint")} checked={share} onChange={setShare} />
                  {ownPppoe && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field id="v6-user" label={t("net.pppoe_user")} value={user} onChange={setUser} mono={false} maxLength={128} />
                      <Field
                        id="v6-pass"
                        label={t("common.password")}
                        type="password"
                        value={pass}
                        onChange={setPass}
                        mono={false}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder={needPass ? "" : t("net.keep_password")}
                      />
                    </div>
                  )}
                </div>
              )}
              {!bridge && (
                <>
                  <div className="space-y-3 rounded-lg border p-3">
                    <Toggle label={t("net.auto_dns")} hint={t("net.auto_dns_hint")} checked={autoDns} onChange={setAutoDns} />
                    {!autoDns && (
                      <div className="grid grid-cols-1 gap-3">
                        <Field id="v6-dns1" label={t("internet.dns1")} value={dns1} onChange={setDns1} error={dnsErr(dns1)} placeholder="2606:4700:4700::1111" maxLength={45} />
                        <Field id="v6-dns2" label={t("internet.dns2")} value={dns2} onChange={setDns2} error={dnsErr(dns2)} placeholder="2606:4700:4700::1001" maxLength={45} />
                      </div>
                    )}
                  </div>
                  <Pick label={t("net.v6_lan")} value={lanAssign} values={LAN} onChange={setLanAssign} render={(v) => label("lan", v)} />
                </>
              )}
            </>
          )}
          <p className="text-xs text-warning-ink">{t("net.v6_warn")}</p>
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
