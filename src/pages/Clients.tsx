import { useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react"
import type { Client } from "../../shared/types"
import { useOverview } from "@/lib/api"
import { clientIcon, clientTypeLabel, connectionLabel, formatBytes, formatDuration, formatRate, networkLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { CopyButton } from "@/components/copy-button"
import { PageHeader } from "@/components/PageHeader"
import { StatusDot } from "@/components/StatusDot"

type Filter = "all" | "wifi" | "wired" | "guest" | "offline"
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

export default function ClientsPage() {
  const { data, isPending } = useOverview()
  const { t } = useI18n()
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
    }
  }, [data])

  const sel = data?.clients.find((c) => c.mac === selected)
  const SelIcon = sel ? clientIcon(sel.clientType, sel.wired) : null
  const tabs: [Filter, string][] = [
    ["all", t("common.online")],
    ["wifi", "Wi‑Fi"],
    ["wired", t("conn.wired")],
    ["guest", t("net.guest")],
    ["offline", t("common.offline")],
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
        <div className="relative lg:w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("clients.search")} className="bg-card/60 pl-9" maxLength={64} />
        </div>
      </div>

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
                <SortHead k="up" className="pr-4 text-right">
                  {t("common.upload")}
                </SortHead>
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
                          <div className="max-w-56 truncate font-medium">{c.name}</div>
                          {c.network !== "main" && (
                            <Badge variant="outline" className="mt-0.5 h-4 px-1.5 text-[10px]">
                              {networkLabel(t, c.network)}
                            </Badge>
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
                    <TableCell className="pr-4 text-right text-xs text-muted-foreground tabular">{c.online ? formatRate(c.upSpeed) : "—"}</TableCell>
                  </TableRow>
                )
              })}
              {rows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                    {t("clients.none")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Card>
      {data?.trackingSince && <p className="mt-3 text-xs text-muted-foreground">{t("clients.usage_note", { time: formatDuration(Date.now() - data.trackingSince) })}</p>}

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
                  <StatusDot status={sel.online ? "ok" : "off"} /> {sel.online ? t("common.online") : t("common.offline")}
                </SheetDescription>
              </SheetHeader>
              <div className="overflow-y-auto px-4 pb-6">
                <div className="mb-4 grid grid-cols-2 gap-3">
                  <Stat icon={<ArrowDown className="size-3" />} label={t("common.download")} value={formatRate(sel.downSpeed)} />
                  <Stat icon={<ArrowUp className="size-3" />} label={t("common.upload")} value={formatRate(sel.upSpeed)} />
                  <Stat icon={<ArrowDown className="size-3" />} label={t("clients.received")} value={formatBytes(sel.usageDown ?? 0)} />
                  <Stat icon={<ArrowUp className="size-3" />} label={t("clients.sent")} value={formatBytes(sel.usageUp ?? 0)} />
                </div>
                <Field label={t("common.ip_address")} value={sel.ip} mono copy={sel.ip || undefined} />
                <Field label={t("common.mac_address")} value={sel.mac} mono copy={sel.mac} />
                <Field label={t("common.connection")} value={connectionLabel(t, sel.connectionType, sel.wired)} />
                <Field label={t("clients.network")} value={networkLabel(t, sel.network)} />
                <Field label={t("clients.connected_to")} value={nodeName(sel.nodeMac)} />
                <Field label={t("clients.type")} value={clientTypeLabel(t, sel.clientType)} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
