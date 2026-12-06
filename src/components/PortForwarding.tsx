import { useState } from "react"
import { ArrowRight, ArrowRightLeft, Check, ChevronsUpDown, Gamepad2, Pencil, Plus, Server, Trash2, Users } from "lucide-react"
import { toast } from "sonner"
import { parsePortSpec } from "../../shared/portforward"
import type { Client, PortForward, PortForwardInput, PortProtocol } from "../../shared/types"
import { ApiError, api, useOverview, usePortForwards, useRouterMutation } from "@/lib/api"
import { clientIcon } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { PORT_PRESETS, type PortPreset } from "@/lib/port-presets"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PROTOCOLS: PortProtocol[] = ["ALL", "TCP", "UDP"]
const KEY = ["port-forwarding"]

const span = (spec: string) => {
  const [a, b = a] = spec.split("-").map(Number)
  return b - a
}

/** E-mail form: the router's local app channel logs in with the TP-Link account (e-mail + the password used to sign in here). */
function AccountForm({ initial, error, onDone, onCancel }: { initial?: string; error?: unknown; onDone: () => void; onCancel?: () => void }) {
  const { t } = useI18n()
  const [email, setEmail] = useState(initial ?? "")
  const save = useRouterMutation((e: string) => api.setPortForwardAccount(e), KEY)
  const ok = EMAIL.test(email.trim())

  return (
    <form
      className="max-w-md space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ok || save.isPending) return
        save.mutate(email.trim(), {
          onSuccess: () => {
            toast.success(t("pf.account_ok"))
            onDone()
          },
        })
      }}
    >
      <p className="text-sm text-muted-foreground">{t("pf.account_hint")}</p>
      <div className="space-y-2">
        <Label htmlFor="pf-email">{t("pf.account_email")}</Label>
        <Input id="pf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="username" maxLength={254} />
      </div>
      {(save.error ?? error) != null && <p className="text-sm text-critical-ink">{errorText(t, save.error ?? error)}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={!ok || save.isPending}>
          {save.isPending && <Spinner size="sm" />} {t("pf.account_connect")}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("action.cancel")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("pf.account_note")}</p>
    </form>
  )
}

/** Searchable list of common service and game ports; picking one fills the port fields. */
function PresetPicker({ onPick, current }: { onPick: (p: PortPreset) => void; current?: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const label = (p: PortPreset) => `${p.port} · ${p.protocol === "ALL" ? t("pf.both") : p.protocol}`
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="shrink-0 gap-1.5 font-normal" aria-label={t("pf.presets")}>
          <Gamepad2 className="size-4 text-muted-foreground" />
          <span className="hidden sm:inline">{t("pf.presets")}</span>
          <ChevronsUpDown className="size-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t("pf.preset_search")} />
          <CommandList className="max-h-72">
            <CommandEmpty>{t("pf.preset_none")}</CommandEmpty>
            {(["services", "games"] as const).map((g) => (
              <CommandGroup key={g} heading={t(g === "services" ? "pf.group_services" : "pf.group_games")}>
                {PORT_PRESETS.filter((p) => p.group === g).map((p) => (
                  <CommandItem
                    key={p.name}
                    value={`${p.name} ${p.port}`}
                    onSelect={() => {
                      onPick(p)
                      setOpen(false)
                    }}
                  >
                    {g === "services" ? <Server /> : <Gamepad2 />}
                    <span className="truncate">{p.name}</span>
                    {current === p.name && <Check className="size-3.5" />}
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{label(p)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Searchable list of the devices on the network right now; picking one fills the IP. */
function DevicePicker({ clients, value, onPick }: { clients: Client[]; value: string; onPick: (ip: string) => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="shrink-0 gap-1.5 font-normal" aria-label={t("pf.pick_device")}>
          <Users className="size-4 text-muted-foreground" />
          <span className="hidden sm:inline">{t("pf.devices")}</span>
          <ChevronsUpDown className="size-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t("pf.device_search")} />
          <CommandList className="max-h-72">
            <CommandEmpty>{t("pf.no_devices")}</CommandEmpty>
            <CommandGroup heading={t("pf.devices_online", { n: clients.length })}>
              {clients.map((c) => {
                const Icon = clientIcon(c.clientType, c.wired)
                return (
                  <CommandItem
                    key={c.mac}
                    value={`${c.name} ${c.ip} ${c.mac}`}
                    onSelect={() => {
                      onPick(c.ip)
                      setOpen(false)
                    }}
                  >
                    <Icon />
                    <span className="truncate">{c.name}</span>
                    {value === c.ip && <Check className="size-3.5" />}
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{c.ip}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function RuleDialog({
  open,
  onOpenChange,
  rule,
  clients,
  save,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  rule?: PortForward
  clients: Client[]
  save: (r: PortForwardInput) => Promise<unknown>
}) {
  const { t } = useI18n()
  const [preset, setPreset] = useState<string>()
  const [name, setName] = useState(rule?.name ?? "")
  const [protocol, setProtocol] = useState<PortProtocol>(rule?.protocol ?? "ALL")
  const [externalPort, setExternalPort] = useState(rule?.externalPort ?? "")
  const [internalIp, setInternalIp] = useState(rule?.internalIp ?? "")
  const [internalPort, setInternalPort] = useState(rule?.internalPort ?? "")
  const [busy, setBusy] = useState(false)

  const ext = parsePortSpec(externalPort)
  const int = internalPort.trim() ? parsePortSpec(internalPort) : ext
  const nameOk = name.trim().length > 0 && [...name.trim()].length <= 32
  const ipOk = IPV4.test(internalIp.trim())
  const spanOk = !ext || !int || span(ext) === span(int)
  const valid = nameOk && !!ext && !!int && ipOk && spanOk

  async function submit() {
    setBusy(true)
    try {
      await save({ name: name.trim(), protocol, externalPort: ext!, internalIp: internalIp.trim(), internalPort: int! })
      toast.success(rule ? t("pf.changed") : t("pf.added"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("pf.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{rule ? t("pf.edit_title") : t("pf.add_title")}</DialogTitle>
          <DialogDescription>{t("pf.dialog_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && valid) submit()
          }}
        >
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="space-y-2">
              <Label htmlFor="pf-name">{t("common.name")}</Label>
              <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Plex" maxLength={32} autoComplete="off" />
            </div>
            <div className="space-y-2">
              <Label>{t("pf.protocol")}</Label>
              <Select value={protocol} onValueChange={(v) => setProtocol(v as PortProtocol)}>
                <SelectTrigger className="w-36" aria-label={t("pf.protocol")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROTOCOLS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p === "ALL" ? t("pf.both") : p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pf-ext">{t("pf.external_port")}</Label>
            <div className="flex gap-2">
              <Input
                id="pf-ext"
                value={externalPort}
                onChange={(e) => {
                  setExternalPort(e.target.value)
                  setPreset(undefined)
                }}
                placeholder="8080 / 8000-8010"
                className="font-mono"
                inputMode="numeric"
                autoComplete="off"
                maxLength={11}
              />
              <PresetPicker
                current={preset}
                onPick={(p) => {
                  setExternalPort(p.port)
                  setInternalPort("")
                  setProtocol(p.protocol)
                  // Name the rule after the preset unless the user already typed their own name.
                  if (!name.trim() || PORT_PRESETS.some((x) => x.name === name.trim())) setName(p.name.slice(0, 32))
                  setPreset(p.name)
                }}
              />
            </div>
            {externalPort.trim() && !ext ? (
              <p className="text-xs text-critical-ink">{t("pf.bad_port")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("pf.preset_hint")}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="pf-ip">{t("pf.internal_ip")}</Label>
            <div className="flex gap-2">
              <Input id="pf-ip" value={internalIp} onChange={(e) => setInternalIp(e.target.value)} placeholder="192.168.1.20" className="font-mono" autoComplete="off" maxLength={15} />
              <DevicePicker clients={clients} value={internalIp.trim()} onPick={setInternalIp} />
            </div>
            {internalIp.trim() && !ipOk ? (
              <p className="text-xs text-critical-ink">{t("reserve.bad_ip")}</p>
            ) : clients.find((c) => c.ip === internalIp.trim()) ? (
              <p className="text-xs text-muted-foreground">{clients.find((c) => c.ip === internalIp.trim())!.name}</p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="pf-int">{t("pf.internal_port")}</Label>
            <Input id="pf-int" value={internalPort} onChange={(e) => setInternalPort(e.target.value)} placeholder={ext ? t("pf.same_as", { port: ext }) : t("pf.same")} className="font-mono" inputMode="numeric" autoComplete="off" maxLength={11} />
          </div>
          {internalPort.trim() && !int && <p className="text-xs text-critical-ink">{t("pf.bad_port")}</p>}
          {!spanOk && <p className="text-xs text-critical-ink">{t("pf.bad_span")}</p>}
          <p className="text-xs text-muted-foreground">{t("pf.reserve_tip")}</p>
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

/** Port forwarding rules, managed over the router's local app channel. */
export function PortForwarding({ className }: { className?: string }) {
  const { t } = useI18n()
  const { data, error, isPending } = usePortForwards()
  const overview = useOverview()
  const [editing, setEditing] = useState<{ rule?: PortForward } | null>(null)
  const [removing, setRemoving] = useState<PortForward | null>(null)
  const [changingAccount, setChangingAccount] = useState(false)
  const add = useRouterMutation(api.addPortForward, KEY)
  const modify = useRouterMutation(({ id, r }: { id: string; r: PortForwardInput }) => api.modifyPortForward(id, r), KEY)
  const remove = useRouterMutation(api.removePortForward, KEY)

  const clients = (overview.data?.clients ?? []).filter((c) => c.ip && !c.ip.includes(":"))
  const nameByIp = new Map(clients.map((c) => [c.ip, c.name]))
  const accountError = error instanceof ApiError && (error.key === "tmp_auth_failed" || error.key === "tmp_account_required")
  const needsAccount = data?.status === "needs_account" || accountError || changingAccount
  const rules = data?.rules ?? []
  const full = !!data && rules.length >= data.max

  return (
    <Card className={`gap-3 ${className ?? ""}`}>
      <CardHeader className="flex flex-row items-center gap-2">
        <ArrowRightLeft className="size-4 text-muted-foreground" />
        <CardTitle className="text-sm font-medium">{t("pf.title")}</CardTitle>
        {data?.status === "ready" && !needsAccount && (
          <div className="ml-auto flex items-center gap-3">
            <span className="text-xs text-muted-foreground tabular-nums">
              {rules.length}/{data.max}
            </span>
            <Button size="sm" variant="outline" disabled={full} onClick={() => setEditing({})} title={full ? t("pf.full") : undefined}>
              <Plus className="size-4" /> {t("pf.add")}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : needsAccount ? (
          <AccountForm
            initial={data?.account}
            error={accountError ? error : undefined}
            onDone={() => setChangingAccount(false)}
            onCancel={changingAccount && !accountError ? () => setChangingAccount(false) : undefined}
          />
        ) : error ? (
          <p className="py-6 text-center text-sm text-critical-ink">{errorText(t, error)}</p>
        ) : (
          <>
            <div className="-mx-6 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-6">{t("common.name")}</TableHead>
                    <TableHead>{t("pf.external_port")}</TableHead>
                    <TableHead>{t("pf.destination")}</TableHead>
                    <TableHead className="hidden sm:table-cell">{t("pf.protocol")}</TableHead>
                    <TableHead className="w-24 pr-4" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.map((r) => (
                    <TableRow key={r.id} className="hover:bg-transparent">
                      <TableCell className="pl-6 font-medium">{r.name}</TableCell>
                      <TableCell className="font-mono text-xs">{r.externalPort}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <ArrowRight className="size-3 text-muted-foreground" />
                          {r.internalIp}:{r.internalPort}
                        </div>
                        {nameByIp.get(r.internalIp) && <div className="text-xs text-muted-foreground">{nameByIp.get(r.internalIp)}</div>}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="secondary">{r.protocol === "ALL" ? t("pf.both") : r.protocol}</Badge>
                      </TableCell>
                      <TableCell className="pr-4 text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={t("pf.edit_title")} onClick={() => setEditing({ rule: r })}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-critical-ink" aria-label={t("pf.remove")} onClick={() => setRemoving(r)}>
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {rules.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                        {t("pf.none")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            {data?.account && (
              <p className="mt-3 text-xs text-muted-foreground">
                {t("pf.account_in_use", { email: data.account })}{" "}
                <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setChangingAccount(true)}>
                  {t("pf.account_change")}
                </button>
              </p>
            )}
          </>
        )}
      </CardContent>

      {editing && (
        <RuleDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          rule={editing.rule}
          clients={clients.filter((c) => c.online).sort((a, b) => a.name.localeCompare(b.name))}
          save={(r) => (editing.rule ? modify.mutateAsync({ id: editing.rule.id, r }) : add.mutateAsync(r))}
        />
      )}
      <ConfirmAction
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={t("pf.confirm_remove", { name: removing?.name ?? "" })}
        description={<p>{t("pf.remove_warn", { port: removing?.externalPort ?? "" })}</p>}
        confirm={t("pf.remove")}
        onConfirm={() => {
          const r = removing
          if (!r) return
          remove.mutate(r.id, {
            onSuccess: () => toast.success(t("pf.removed")),
            onError: (err) => toast.error(t("pf.failed"), { description: errorText(t, err) }),
          })
        }}
      />
    </Card>
  )
}
