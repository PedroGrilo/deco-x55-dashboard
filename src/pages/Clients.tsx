import { useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { ArrowDown, ArrowUp, ArrowUpDown, Ban, LockOpen, MoreHorizontal, Pencil, Pin, Plus, Search, StickyNote, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { BlockedClient, Client, LabelUpdate, Reservation } from "../../shared/types"
import { api, useBlocked, useOverview, useOverviewMutation, useReservations, useRouterMutation } from "@/lib/api"
import { clientIcon, clientTypeLabel, connectionLabel, formatBytes, formatDuration, formatRate, networkLabel, timeAgo } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ConfirmAction } from "@/components/ConfirmAction"
import { CopyButton } from "@/components/copy-button"
import { LabelDialog } from "@/components/LabelDialog"
import { PageHeader } from "@/components/PageHeader"
import { ClientMeshSection } from "@/components/Mesh"
import { ReservationDialog } from "@/components/ReservationDialog"
import { StatusDot } from "@/components/StatusDot"

type Filter = "all" | "wifi" | "wired" | "guest" | "offline" | "blocked" | "reserved"
type SortKey = "name" | "ip" | "usage" | "down" | "up"

const ipNum = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + (Number(p) || 0), 0)
const usage = (c: Client) => (c.usageDown ?? 0) + (c.usageUp ?? 0)

function Field({ label, value, mono, copy }: { label: string; value?: ReactNode; mono?: boolean; copy?: string }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 border-b text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("flex items-center gap-1 text-right", mono && "font-mono text-xs")}>
        {value || "—"}
        {copy && <CopyButton value={copy} size="sm" className="size-6 text-muted-foreground hover:text-foreground" aria-label={t("action.copy")} />}
      </span>
    </div>
  )
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-muted/50 p-3">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tracking-tight">{value}</div>
    </div>
  )
}

/** Per-row actions. Kept outside the page so an open menu survives the periodic refresh. */
function RowMenu({
  c,
  blocked,
  reserved,
  onEdit,
  onForget,
  onBlock,
  onUnblock,
  onReserve,
}: {
  c: Client
  blocked: boolean
  reserved?: Reservation
  onEdit: (c: Client) => void
  onForget: (c: Client) => void
  onBlock: (c: Client) => void
  onUnblock: (mac: string) => void
  onReserve: (c: Client) => void
}) {
  const { t } = useI18n()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={t("action.more")} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => onEdit(c)}>
          <Pencil /> {t("label.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onReserve(c)}>
          <Pin /> {reserved ? t("reserve.change_action") : t("reserve.action")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {blocked ? (
          <DropdownMenuItem onSelect={() => onUnblock(c.mac)}>
            <LockOpen /> {t("block.unblock")}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" onSelect={() => onBlock(c)}>
            <Ban /> {t("block.action")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" disabled={c.online} onSelect={() => onForget(c)}>
          <Trash2 /> {c.online ? t("forget.online_hint") : t("forget.action")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Who to forget: one client, or every offline client when `all` is set. */
type ForgetTarget = { all: true; count: number } | { all?: false; client: Client }

export default function ClientsPage() {
  const { data, isPending } = useOverview()
  const { t, locale } = useI18n()
  const [editing, setEditing] = useState<Client | null>(null)
  const [forgetting, setForgetting] = useState<ForgetTarget | null>(null)
  const label = useOverviewMutation(({ mac, u }: { mac: string; u: LabelUpdate }) => api.labelClient(mac, u))
  const forget = useOverviewMutation((macs?: string[]) => api.forgetClients(macs))
  const { data: blockedList } = useBlocked()
  const { data: reservations } = useReservations()
  const [blocking, setBlocking] = useState<Client | null>(null)
  /** reservation being added or edited; `client` set when started from a client */
  const [reserving, setReserving] = useState<{ client?: Client; current?: Reservation } | null>(null)
  const [unreserving, setUnreserving] = useState<Reservation | null>(null)
  const renameOnRouter = useRouterMutation(({ mac, name }: { mac: string; name: string }) => api.renameClient(mac, name), [])
  const block = useRouterMutation((mac: string) => api.block(mac), ["blocked"])
  const unblock = useRouterMutation((mac: string) => api.unblock(mac), ["blocked"])
  const saveReservation = useRouterMutation(
    ({ mac, ip, existing }: { mac: string; ip: string; existing: boolean }) => (existing ? api.modifyReservation(mac, ip) : api.addReservation({ mac, ip })),
    ["reservations"],
  )
  const removeReservation = useRouterMutation((mac: string) => api.removeReservation(mac), ["reservations"])
  const blockedMacs = useMemo(() => new Set((blockedList ?? []).map((b) => b.mac)), [blockedList])
  const reservedBy = useMemo(() => new Map((reservations ?? []).map((r) => [r.mac, r])), [reservations])
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "down", dir: -1 })
  const selected = params.get("mac")
  const select = (mac: string | null) => setParams(mac ? { mac } : {}, { replace: true })

  const nodeName = (mac?: string) => data?.nodes.find((n) => n.mac === mac)?.name ?? "—"

  const rows = useMemo(() => {
    let list = data?.clients ?? []
    if (filter === "wifi") list = list.filter((c) => c.online && !c.wired)
    else if (filter === "wired") list = list.filter((c) => c.online && c.wired)
    else if (filter === "guest") list = list.filter((c) => c.network === "guest")
    else if (filter === "offline") list = list.filter((c) => !c.online)
    else list = list.filter((c) => c.online)
    const term = q.trim().toLowerCase()
    if (term) list = list.filter((c) => [c.name, c.ip, c.mac].some((v) => v.toLowerCase().includes(term)))
    const cmp: Record<SortKey, (a: Client, b: Client) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      ip: (a, b) => ipNum(a.ip) - ipNum(b.ip),
      usage: (a, b) => usage(a) - usage(b),
      down: (a, b) => a.downSpeed - b.downSpeed,
      up: (a, b) => a.upSpeed - b.upSpeed,
    }
    return [...list].sort((a, b) => cmp[sort.key](a, b) * sort.dir || a.name.localeCompare(b.name))
  }, [data, q, filter, sort])

  const counts = useMemo(() => {
    const c = data?.clients ?? []
    return {
      all: c.filter((x) => x.online).length,
      wifi: c.filter((x) => x.online && !x.wired).length,
      wired: c.filter((x) => x.online && x.wired).length,
      guest: c.filter((x) => x.network === "guest").length,
      offline: c.filter((x) => !x.online).length,
      blocked: blockedList?.length ?? 0,
      reserved: reservations?.length ?? 0,
    }
  }, [data, blockedList, reservations])

  async function doForget(target: ForgetTarget) {
    try {
      const r = await forget.mutateAsync(target.all ? undefined : [target.client.mac])
      if (!target.all && target.client.mac === selected) select(null)
      toast.success(target.all ? t("forget.done_many", { n: r.forgotten }) : t("forget.done_one", { name: target.client.name }))
    } catch (err) {
      toast.error(t("forget.failed"), { description: errorText(t, err) })
    }
  }

  async function doBlock(c: Client) {
    try {
      await block.mutateAsync(c.mac)
      toast.success(t("block.done", { name: c.name }))
    } catch (err) {
      toast.error(t("block.failed"), { description: errorText(t, err) })
    }
  }

  async function doUnblock(mac: string) {
    const name = clientName(mac) ?? blockedList?.find((b) => b.mac === mac)?.name ?? mac
    try {
      await unblock.mutateAsync(mac)
      toast.success(t("block.undone", { name }))
    } catch (err) {
      toast.error(t("block.unblock_failed"), { description: errorText(t, err) })
    }
  }

  async function doUnreserve(r: Reservation) {
    try {
      await removeReservation.mutateAsync(r.mac)
      toast.success(t("reserve.removed"))
    } catch (err) {
      toast.error(t("reserve.failed"), { description: errorText(t, err) })
    }
  }

  const clientName = (mac: string) => data?.clients.find((c) => c.mac === mac)?.name
  const term = q.trim().toLowerCase()
  const matches = (...v: (string | undefined)[]) => !term || v.some((x) => x?.toLowerCase().includes(term))
  const blockedRows: BlockedClient[] = (blockedList ?? []).map((b) => ({ ...b, name: clientName(b.mac) ?? b.name })).filter((b) => matches(b.name, b.mac))
  const reservedRows = (reservations ?? [])
    .map((r) => ({ ...r, name: clientName(r.mac) }))
    .filter((r) => matches(r.name, r.mac, r.ip))
    .sort((a, b) => ipNum(a.ip) - ipNum(b.ip))

  const sel = data?.clients.find((c) => c.mac === selected)
  const SelIcon = sel ? clientIcon(sel.clientType, sel.wired) : null
  const tabs: [Filter, string][] = [
    ["all", t("common.online")],
    ["wifi", "Wi‑Fi"],
    ["wired", t("conn.wired")],
    ["guest", t("net.guest")],
    ["offline", t("common.offline")],
    ["blocked", t("block.tab")],
    ["reserved", t("reserve.tab")],
  ]

  function SortHead({ k, children, className }: { k: SortKey; children: ReactNode; className?: string }) {
    const active = sort.key === k
    return (
      <TableHead className={className} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
        <button
          className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}
          onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((s.dir * -1) as 1 | -1) : k === "name" || k === "ip" ? 1 : -1 }))}
        >
          {children}
          <ArrowUpDown className={cn("size-3", !active && "opacity-40")} />
        </button>
      </TableHead>
    )
  }

  return (
    <div>
      <PageHeader title={t("nav.clients")} description={t("clients.description")} />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="min-w-0 overflow-x-auto">
          <TabsList>
            {tabs.map(([k, label]) => (
              <TabsTrigger key={k} value={k} className="gap-1.5">
                {label} <span className="text-xs text-muted-foreground tabular">{counts[k]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          {filter === "reserved" && (
            <Button variant="outline" size="sm" className="h-9 shrink-0" onClick={() => setReserving({})}>
              <Plus className="size-4" /> {t("reserve.add")}
            </Button>
          )}
          {filter === "offline" && counts.offline > 0 && (
            <Button variant="outline" size="sm" className="h-9 shrink-0" onClick={() => setForgetting({ all: true, count: counts.offline })}>
              <Trash2 className="size-4" /> {t("forget.all")}
            </Button>
          )}
          <div className="relative w-full lg:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("clients.search")} className="bg-card/60 pl-9" maxLength={64} />
          </div>
        </div>
      </div>

      {filter === "blocked" ? (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">{t("common.name")}</TableHead>
                <TableHead>MAC</TableHead>
                <TableHead className="hidden md:table-cell">{t("clients.type")}</TableHead>
                <TableHead className="w-32 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {blockedRows.map((b) => {
                const Icon = clientIcon(b.clientType, false)
                return (
                  <TableRow key={b.mac} className="hover:bg-transparent">
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-critical/12 text-critical-ink">
                          <Icon className="size-4" />
                        </div>
                        <span className="truncate font-medium">{b.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{b.mac}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{clientTypeLabel(t, b.clientType)}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button variant="outline" size="sm" disabled={unblock.isPending} onClick={() => doUnblock(b.mac)}>
                        <LockOpen className="size-3.5" /> {t("block.unblock")}
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
              {blockedRows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                    {t("block.none")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      ) : filter === "reserved" ? (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">{t("common.name")}</TableHead>
                <TableHead>{t("reserve.ip")}</TableHead>
                <TableHead className="hidden md:table-cell">MAC</TableHead>
                <TableHead className="w-24 pr-2" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {reservedRows.map((r) => (
                <TableRow key={r.mac} className="hover:bg-transparent">
                  <TableCell className="pl-4 font-medium">{r.name ?? <span className="text-muted-foreground">{t("reserve.unknown")}</span>}</TableCell>
                  <TableCell className="font-mono text-xs">{r.ip}</TableCell>
                  <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">{r.mac}</TableCell>
                  <TableCell className="pr-2 text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={t("reserve.change_action")} onClick={() => setReserving({ current: r })}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-critical-ink" aria-label={t("reserve.remove")} onClick={() => setUnreserving(r)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {reservedRows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                    {t("reserve.none")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      ) : (
      <Card className="overflow-hidden py-0">
        {isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortHead k="name" className="pl-4">
                  {t("common.name")}
                </SortHead>
                <SortHead k="ip">IP</SortHead>
                <TableHead className="hidden xl:table-cell">MAC</TableHead>
                <TableHead>{t("common.connection")}</TableHead>
                <TableHead className="hidden lg:table-cell">Deco</TableHead>
                <SortHead k="usage" className="hidden text-right md:table-cell">
                  {t("clients.usage")}
                </SortHead>
                <SortHead k="down" className="text-right">
                  {t("common.download")}
                </SortHead>
                <SortHead k="up" className="text-right">
                  {t("common.upload")}
                </SortHead>
                <TableHead className="w-12 pr-2">
                  <span className="sr-only">{t("action.more")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => {
                const Icon = clientIcon(c.clientType, c.wired)
                return (
                  <TableRow key={c.mac} className="cursor-pointer" onClick={() => select(c.mac)}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <div className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground/70">
                          <Icon className="size-4" />
                          <StatusDot status={c.online ? "ok" : "off"} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-surface" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex max-w-56 items-center gap-1.5 font-medium">
                            <span className="truncate">{c.name}</span>
                            {c.note && <StickyNote className="size-3 shrink-0 text-muted-foreground" aria-label={t("label.has_note")} />}
                            {reservedBy.has(c.mac) && <Pin className="size-3 shrink-0 text-muted-foreground" aria-label={t("reserve.has")} />}
                            {blockedMacs.has(c.mac) && (
                              <Badge variant="outline" className="h-4 shrink-0 border-critical/40 px-1.5 text-[10px] text-critical-ink">
                                {t("block.badge")}
                              </Badge>
                            )}
                          </div>
                          {!c.online && c.lastSeen ? (
                            <div className="text-xs text-muted-foreground">{t("clients.last_seen", { time: timeAgo(c.lastSeen, locale) })}</div>
                          ) : (
                            c.network !== "main" && (
                              <Badge variant="outline" className="mt-0.5 h-4 px-1.5 text-[10px]">
                                {networkLabel(t, c.network)}
                              </Badge>
                            )
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{c.ip || "—"}</TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground xl:table-cell">{c.mac}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="font-normal">
                        {connectionLabel(t, c.connectionType, c.wired)}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{nodeName(c.nodeMac)}</TableCell>
                    <TableCell className="hidden text-right text-xs text-muted-foreground tabular md:table-cell">{usage(c) > 0 ? formatBytes(usage(c)) : "—"}</TableCell>
                    <TableCell className="text-right text-xs tabular">{c.online ? formatRate(c.downSpeed) : "—"}</TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular">{c.online ? formatRate(c.upSpeed) : "—"}</TableCell>
                    <TableCell className="pr-2 text-right">
                      <RowMenu
                        c={c}
                        blocked={blockedMacs.has(c.mac)}
                        reserved={reservedBy.get(c.mac)}
                        onEdit={setEditing}
                        onForget={(client) => setForgetting({ client })}
                        onBlock={setBlocking}
                        onUnblock={doUnblock}
                        onReserve={(client) => setReserving({ client, current: reservedBy.get(client.mac) })}
                      />
                    </TableCell>
                  </TableRow>
                )
              })}
              {rows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="py-12 text-center text-muted-foreground">
                    {t("clients.none")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Card>
      )}
      {data?.trackingSince && filter !== "blocked" && filter !== "reserved" && <p className="mt-3 text-xs text-muted-foreground">{t("clients.usage_note", { time: formatDuration(Date.now() - data.trackingSince) })}</p>}

      <Sheet open={!!sel} onOpenChange={(o) => !o && select(null)}>
        <SheetContent className="w-full sm:max-w-md">
          {sel && SelIcon && (
            <>
              <SheetHeader>
                <div className="mb-2 grid size-12 place-items-center rounded-xl bg-brand/14 text-brand">
                  <SelIcon className="size-6" />
                </div>
                <SheetTitle>{sel.name}</SheetTitle>
                <SheetDescription className="flex items-center gap-2">
                  <StatusDot status={sel.online ? "ok" : "off"} />
                  {sel.online ? t("common.online") : sel.lastSeen ? t("clients.last_seen", { time: timeAgo(sel.lastSeen, locale) }) : t("common.offline")}
                </SheetDescription>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(sel)}>
                    <Pencil className="size-3.5" /> {t("label.edit")}
                  </Button>
                  {blockedMacs.has(sel.mac) ? (
                    <Button variant="outline" size="sm" disabled={unblock.isPending} onClick={() => doUnblock(sel.mac)}>
                      <LockOpen className="size-3.5" /> {t("block.unblock")}
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" className="text-critical-ink" onClick={() => setBlocking(sel)}>
                      <Ban className="size-3.5" /> {t("block.action")}
                    </Button>
                  )}
                  {!sel.online && (
                    <Button variant="outline" size="sm" className="text-critical-ink" onClick={() => setForgetting({ client: sel })}>
                      <Trash2 className="size-3.5" /> {t("forget.action")}
                    </Button>
                  )}
                </div>
              </SheetHeader>
              <div className="overflow-y-auto px-4 pb-6">
                {sel.note && (
                  <div className="mb-4 rounded-xl border bg-muted/50 p-3 text-sm whitespace-pre-wrap">
                    <div className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <StickyNote className="size-3" /> {t("label.note")}
                    </div>
                    {sel.note}
                  </div>
                )}
                <div className="mb-4 grid grid-cols-2 gap-3">
                  <Stat icon={<ArrowDown className="size-3" />} label={t("common.download")} value={formatRate(sel.downSpeed)} />
                  <Stat icon={<ArrowUp className="size-3" />} label={t("common.upload")} value={formatRate(sel.upSpeed)} />
                  <Stat icon={<ArrowDown className="size-3" />} label={t("clients.received")} value={formatBytes(sel.usageDown ?? 0)} />
                  <Stat icon={<ArrowUp className="size-3" />} label={t("clients.sent")} value={formatBytes(sel.usageUp ?? 0)} />
                </div>
                <Field label={t("common.ip_address")} value={sel.ip} mono copy={sel.ip || undefined} />
                <Field
                  label={t("reserve.field")}
                  value={
                    <>
                      <span className={cn(reservedBy.has(sel.mac) ? "font-mono text-xs" : "text-muted-foreground")}>{reservedBy.get(sel.mac)?.ip ?? t("reserve.no")}</span>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setReserving({ client: sel, current: reservedBy.get(sel.mac) })}>
                        {reservedBy.has(sel.mac) ? t("action.edit") : t("reserve.action_short")}
                      </Button>
                      {reservedBy.has(sel.mac) && (
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-critical-ink" onClick={() => setUnreserving(reservedBy.get(sel.mac)!)}>
                          {t("reserve.remove")}
                        </Button>
                      )}
                    </>
                  }
                />
                <Field label={t("common.mac_address")} value={sel.mac} mono copy={sel.mac} />
                <Field label={t("common.connection")} value={connectionLabel(t, sel.connectionType, sel.wired)} />
                <Field label={t("clients.network")} value={networkLabel(t, sel.network)} />
                <Field label={t("clients.connected_to")} value={nodeName(sel.nodeMac)} />
                <Field label={t("clients.type")} value={clientTypeLabel(t, sel.clientType)} />
                {sel.routerName && <Field label={t("label.router_name_field")} value={sel.routerName} />}
                {sel.online && !sel.wired && (data?.nodes.length ?? 0) > 1 && <ClientMeshSection mac={sel.mac} nodes={data!.nodes} />}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {editing && (
        <LabelDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          name={editing.name}
          routerName={editing.routerName}
          note={editing.note}
          save={(u) => label.mutateAsync({ mac: editing.mac, u })}
          router={{ online: editing.online, rename: (name) => renameOnRouter.mutateAsync({ mac: editing.mac, name }) }}
        />
      )}
      {reserving && (
        <ReservationDialog
          open
          onOpenChange={(o) => !o && setReserving(null)}
          mac={reserving.current?.mac ?? reserving.client?.mac}
          name={reserving.client?.name ?? (reserving.current ? clientName(reserving.current.mac) : undefined)}
          ip={reserving.current?.ip ?? reserving.client?.ip}
          editing={!!reserving.current}
          clients={(data?.clients ?? []).filter((c) => !reservedBy.has(c.mac))}
          save={(mac, ip) => saveReservation.mutateAsync({ mac, ip, existing: !!reserving.current })}
        />
      )}
      <ConfirmAction
        open={!!blocking}
        onOpenChange={(o) => !o && setBlocking(null)}
        destructive
        title={t("block.confirm", { name: blocking?.name ?? "" })}
        description={<p>{t("block.warn")}</p>}
        confirm={t("block.action")}
        onConfirm={() => blocking && doBlock(blocking)}
      />
      <ConfirmAction
        open={!!unreserving}
        onOpenChange={(o) => !o && setUnreserving(null)}
        title={t("reserve.confirm_remove", { ip: unreserving?.ip ?? "" })}
        description={<p>{t("reserve.remove_warn")}</p>}
        confirm={t("reserve.remove")}
        onConfirm={() => unreserving && doUnreserve(unreserving)}
      />
      <ConfirmAction
        open={!!forgetting}
        onOpenChange={(o) => !o && setForgetting(null)}
        destructive
        title={forgetting?.all ? t("forget.confirm_all", { n: forgetting.count }) : t("forget.confirm_one", { name: forgetting?.client.name ?? "" })}
        description={<p>{t("forget.warn")}</p>}
        confirm={t("forget.action")}
        onConfirm={() => forgetting && doForget(forgetting)}
      />
    </div>
  )
}
