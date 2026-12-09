import { useState } from "react"
import { Check, ChevronsUpDown, Pencil, Plus, Rocket, X } from "lucide-react"
import { toast } from "sonner"
import { BANDWIDTH_MAX, BANDWIDTH_MIN, PRIORITY_HOURS } from "../../../shared/qos"
import type { Client, QosBandwidth, QosSettings } from "../../../shared/types"
import { api, useRouterMutation, useSpeedTest } from "@/lib/api"
import { clientIcon, formatDuration } from "@/lib/format"
import { errorText, isKey, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { Field, Row, SettingsCard } from "./parts"

const KEYS = ["qos"]

function BandwidthDialog({ open, onOpenChange, bw }: { open: boolean; onOpenChange: (o: boolean) => void; bw: QosBandwidth }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setBandwidth, KEYS)
  const speed = useSpeedTest().data?.latest
  const [enable, setEnable] = useState(bw.enable || !bw.down)
  const [down, setDown] = useState(bw.down ? String(bw.down) : "")
  const [up, setUp] = useState(bw.up ? String(bw.up) : "")
  const check = (v: string, max: number) => {
    const n = Number(v)
    return Number.isInteger(n) && n >= BANDWIDTH_MIN && n <= Math.min(max, BANDWIDTH_MAX) ? null : t("qos.bw_range", { max: Math.min(max, BANDWIDTH_MAX) })
  }
  const downErr = enable && check(down, bw.downMax)
  const upErr = enable && check(up, bw.upMax)
  const ok = !enable || (!downErr && !upErr)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("qos.bw_title")}</DialogTitle>
          <DialogDescription>{t("qos.bw_hint")}</DialogDescription>
        </DialogHeader>
        <form
          id="bw-form"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!ok || save.isPending) return
            save.mutate(enable ? { enable, down: Number(down), up: Number(up) } : { enable }, {
              onSuccess: () => {
                onOpenChange(false)
                toast.success(t("qos.bw_saved"))
              },
              onError: (err) => toast.error(t("net.save_failed"), { description: errorText(t, err) }),
            })
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="bw-enable">{t("qos.bw_enable")}</Label>
            <Switch id="bw-enable" checked={enable} onCheckedChange={setEnable} />
          </div>
          {enable && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field id="bw-down" label={`${t("common.download")} (Mbps)`} value={down} onChange={setDown} error={down !== "" && downErr} inputMode="numeric" />
                <Field id="bw-up" label={`${t("common.upload")} (Mbps)`} value={up} onChange={setUp} error={up !== "" && upErr} inputMode="numeric" />
              </div>
              {speed && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDown(String(Math.max(BANDWIDTH_MIN, Math.round(speed.down))))
                    setUp(String(Math.max(BANDWIDTH_MIN, Math.round(speed.up))))
                  }}
                >
                  {t("qos.bw_use_speedtest", { down: Math.round(speed.down), up: Math.round(speed.up) })}
                </Button>
              )}
            </>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("action.cancel")}
          </Button>
          <Button type="submit" form="bw-form" disabled={!ok || save.isPending}>
            {save.isPending && <Spinner size="sm" />} {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Duration labels: 1 h, 2 h, 4 h, always. */
function useDurationLabel() {
  const { t } = useI18n()
  return (h: number) => (h === -1 ? t("qos.always") : t("qos.hours", { n: h }))
}

function PriorityDialog({ open, onOpenChange, clients }: { open: boolean; onOpenChange: (o: boolean) => void; clients: Client[] }) {
  const { t } = useI18n()
  const label = useDurationLabel()
  const save = useRouterMutation(api.setPriority, ["overview"])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [mac, setMac] = useState<string | null>(null)
  const [hours, setHours] = useState<number>(1)
  const picked = clients.find((c) => c.mac === mac)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("qos.prio_add")}</DialogTitle>
          <DialogDescription>{t("qos.prio_hint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("qos.prio_device")}</Label>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-between font-normal" aria-label={t("qos.prio_device")}>
                  <span className="truncate">{picked ? picked.name : t("qos.prio_pick")}</span>
                  <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                <Command>
                  <CommandInput placeholder={t("pf.device_search")} />
                  <CommandList className="max-h-64">
                    <CommandEmpty>{t("pf.no_devices")}</CommandEmpty>
                    <CommandGroup heading={t("pf.devices_online", { n: clients.length })}>
                      {clients.map((c) => {
                        const Icon = clientIcon(c.clientType, c.wired)
                        return (
                          <CommandItem
                            key={c.mac}
                            value={`${c.name} ${c.ip} ${c.mac}`}
                            onSelect={() => {
                              setMac(c.mac)
                              setPickerOpen(false)
                            }}
                          >
                            <Icon />
                            <span className="truncate">{c.name}</span>
                            {mac === c.mac && <Check className="size-3.5" />}
                            <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{c.ip}</span>
                          </CommandItem>
                        )
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1.5">
            <Label>{t("qos.prio_for")}</Label>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("qos.prio_for")}>
              {PRIORITY_HOURS.map((h) => (
                <Button key={h} type="button" size="sm" role="radio" aria-checked={hours === h} variant={hours === h ? "default" : "outline"} onClick={() => setHours(h)}>
                  {label(h)}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("action.cancel")}
          </Button>
          <Button
            disabled={!picked || save.isPending}
            onClick={() =>
              picked &&
              save.mutate(
                { mac: picked.mac, duration: hours === -1 ? -1 : hours * 3600 },
                {
                  onSuccess: () => {
                    onOpenChange(false)
                    toast.success(t("qos.prio_on", { name: picked.name }))
                  },
                  onError: (err) => toast.error(t("net.save_failed"), { description: errorText(t, err) }),
                },
              )
            }
          >
            {save.isPending && <Spinner size="sm" />} {t("qos.prio_apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** QoS: what the network favours, the Internet plan it shares, and devices that jump the queue. */
export function QosCard({ qos, clients, className }: { qos: QosSettings; clients: Client[]; className?: string }) {
  const { t } = useI18n()
  const setMode = useRouterMutation(api.setQosMode, KEYS)
  const unprio = useRouterMutation(api.setPriority, ["overview"])
  const [editing, setEditing] = useState<"bw" | "prio" | null>(null)
  const modeLabel = (m: string) => { const k = `qos.mode.${m}`; return isKey(k) ? t(k) : m }
  const prioritized = clients.filter((c) => c.priority !== undefined)
  const others = clients.filter((c) => c.priority === undefined)
  const close = (o: boolean) => !o && setEditing(null)
  const bw = qos.bandwidth
  const mode = setMode.isPending ? setMode.variables : qos.mode?.mode

  return (
    <SettingsCard icon={Rocket} title="QoS" className={className}>
      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
        <div>
          {qos.mode && (
            <div className="flex min-h-10 items-center justify-between gap-4 border-b text-sm">
              <span className="text-muted-foreground">{t("qos.mode")}</span>
              <span className="flex items-center gap-2">
                {setMode.isPending && <Spinner size="sm" />}
                <Select
                  value={mode}
                  disabled={setMode.isPending}
                  onValueChange={(v) =>
                    setMode.mutate(v as never, {
                      onSuccess: () => toast.success(t("qos.mode_saved", { mode: modeLabel(v) })),
                      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
                    })
                  }
                >
                  <SelectTrigger size="sm" className="min-w-40" aria-label={t("qos.mode")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {qos.mode.modes.map((m) => (
                      <SelectItem key={m} value={m} disabled={m === "custom"}>
                        {modeLabel(m)}
                      </SelectItem>
                    ))}
                    {!qos.mode.modes.includes(qos.mode.mode as never) && <SelectItem value={qos.mode.mode}>{modeLabel(qos.mode.mode)}</SelectItem>}
                  </SelectContent>
                </Select>
              </span>
            </div>
          )}
          {bw && (
            <Row
              label={t("qos.bw")}
              mono={false}
              value={
                <span className="flex items-center gap-2">
                  {bw.enable ? `↓ ${bw.down} · ↑ ${bw.up} Mbps` : t("qos.bw_off")}
                  <Button size="icon" variant="ghost" className="size-7" aria-label={t("qos.bw_title")} onClick={() => setEditing("bw")}>
                    <Pencil className="size-3.5" />
                  </Button>
                </span>
              }
            />
          )}
          <p className="mt-2 text-xs text-muted-foreground">{t("qos.mode_hint")}</p>
        </div>

        <div className="mt-4 lg:mt-0">
          <div className="flex min-h-10 items-center justify-between gap-4 border-b text-sm">
            <span className="text-muted-foreground">{t("qos.prio_title")}</span>
            <Button size="sm" variant="outline" disabled={!others.length} onClick={() => setEditing("prio")}>
              <Plus className="size-3.5" /> {t("qos.prio_add_short")}
            </Button>
          </div>
          {prioritized.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t("qos.prio_none")}</p>
          ) : (
            prioritized.map((c) => {
              const Icon = clientIcon(c.clientType, c.wired)
              const busy = unprio.isPending && unprio.variables?.mac === c.mac
              return (
                <div key={c.mac} className="flex min-h-10 items-center gap-2 border-b text-sm last:border-0">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {c.priority === -1 ? t("qos.always") : t("qos.left", { time: formatDuration((c.priority ?? 0) * 1000) })}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    disabled={busy}
                    aria-label={t("qos.prio_remove", { name: c.name })}
                    onClick={() =>
                      unprio.mutate(
                        { mac: c.mac, duration: 0 },
                        {
                          onSuccess: () => toast.success(t("qos.prio_off", { name: c.name })),
                          onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
                        },
                      )
                    }
                  >
                    {busy ? <Spinner size="sm" /> : <X className="size-3.5" />}
                  </Button>
                </div>
              )
            })
          )}
        </div>
      </div>
      {editing === "bw" && bw && <BandwidthDialog open onOpenChange={close} bw={bw} />}
      {editing === "prio" && <PriorityDialog open onOpenChange={close} clients={others} />}
    </SettingsCard>
  )
}
