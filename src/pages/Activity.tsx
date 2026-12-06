import { useMemo, useState } from "react"
import { RefreshCw, Search, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { NetEventType } from "../../shared/types"
import { api, useLogs, useOverview, useOverviewMutation } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ConfirmAction } from "@/components/ConfirmAction"
import { EventList } from "@/components/EventList"
import { PageHeader } from "@/components/PageHeader"

type EventFilter = "all" | "clients" | "nodes" | "wan"
const groups: Record<Exclude<EventFilter, "all">, NetEventType[]> = {
  clients: ["client_join", "client_leave"],
  nodes: ["node_up", "node_down"],
  wan: ["wan_up", "wan_down"],
}

function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={cn(
            "h-7 rounded-full border px-3 text-xs font-medium transition-colors",
            value === v ? "border-transparent bg-primary text-primary-foreground" : "bg-card/60 text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Events() {
  const { data, isPending } = useOverview()
  const { t } = useI18n()
  const [filter, setFilter] = useState<EventFilter>("all")
  const [confirm, setConfirm] = useState(false)
  const clear = useOverviewMutation(() => api.clearEvents())
  const events = (data?.events ?? []).filter((e) => filter === "all" || groups[filter].includes(e.type))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            ["all", t("events.all")],
            ["clients", t("nav.clients")],
            ["nodes", "Decos"],
            ["wan", "Internet"],
          ]}
        />
        <div className="flex items-center gap-3">
          {data?.trackingSince && <span className="text-xs text-muted-foreground">{t("events.since", { time: formatDuration(Date.now() - data.trackingSince) })}</span>}
          {!!data?.events?.length && (
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setConfirm(true)} disabled={clear.isPending}>
              <Trash2 className="size-3.5" /> {t("events.clear")}
            </Button>
          )}
        </div>
      </div>
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        destructive
        title={t("events.clear_confirm")}
        description={<p>{t("events.clear_warn")}</p>}
        confirm={t("events.clear")}
        onConfirm={() =>
          clear.mutateAsync(undefined).then(
            () => toast.success(t("events.cleared")),
            (err) => toast.error(t("events.clear_failed"), { description: errorText(t, err) }),
          )
        }
      />
      <Card className="overflow-hidden py-0">
        {isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : (
          <EventList events={events} empty={t("events.empty")} />
        )}
      </Card>
      <p className="text-xs text-muted-foreground">{t("events.note")}</p>
    </div>
  )
}

const levelVariant = (level: string) => {
  const l = level.toUpperCase()
  if (/ERR|CRIT|ALERT|EMERG|FATAL/.test(l)) return "critical" as const
  if (/WARN/.test(l)) return "warning" as const
  if (/NOTICE/.test(l)) return "brand" as const
  return "secondary" as const
}

function RouterLogs() {
  const { t } = useI18n()
  const logs = useLogs(true)
  const [q, setQ] = useState("")
  const [level, setLevel] = useState("all")
  const levels = useMemo(() => [...new Set((logs.data?.entries ?? []).map((e) => e.level.toUpperCase()).filter(Boolean))], [logs.data])
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (logs.data?.entries ?? []).filter(
      (e) => (level === "all" || e.level.toUpperCase() === level) && (!term || `${e.content} ${e.type} ${e.time}`.toLowerCase().includes(term)),
    )
  }, [logs.data, q, level])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Chips value={level} onChange={setLevel} options={[["all", t("events.all")], ...levels.map((l) => [l, l] as [string, string])]} />
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("logs.search")} className="bg-card/60 pl-9" maxLength={64} />
        </div>
        <Button variant="outline" size="sm" className="h-9" onClick={() => logs.refetch()} disabled={logs.isFetching}>
          <RefreshCw className={cn("size-4", logs.isFetching && "animate-spin")} /> {t("action.refresh")}
        </Button>
      </div>
      <Card className="overflow-hidden py-0">
        {logs.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-7" />
            ))}
          </div>
        ) : logs.error ? (
          <CardContent className="py-10 text-center text-sm">
            <div className="font-medium">{t("logs.failed")}</div>
            <div className="mt-1 text-muted-foreground">{errorText(t, logs.error)}</div>
          </CardContent>
        ) : (
          <div className={cn("max-h-[65vh] overflow-auto", logs.isFetching && "opacity-60")}>
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-surface">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-44 pl-4">{t("logs.time")}</TableHead>
                  <TableHead className="w-24">{t("logs.level")}</TableHead>
                  <TableHead className="hidden w-28 sm:table-cell">{t("logs.module")}</TableHead>
                  <TableHead className="pr-4">{t("logs.message")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell className="pl-4 font-mono text-xs whitespace-nowrap text-muted-foreground">{e.time || "—"}</TableCell>
                    <TableCell>
                      <Badge variant={levelVariant(e.level)} className="h-5 font-mono text-[10px]">
                        {e.level || "—"}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">{e.type || "—"}</TableCell>
                    <TableCell className="pr-4 font-mono text-xs break-all whitespace-normal">{e.content}</TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                      {t("logs.empty")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      {logs.data && <p className="text-xs text-muted-foreground">{t("logs.count", { shown: rows.length, total: logs.data.total })}</p>}
    </div>
  )
}

export default function ActivityPage() {
  const { t } = useI18n()
  const [tab, setTab] = useState("events")
  return (
    <div>
      <PageHeader title={t("nav.activity")} description={t("activity.description")} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="events">{t("activity.events")}</TabsTrigger>
          <TabsTrigger value="logs">{t("activity.logs")}</TabsTrigger>
        </TabsList>
        <TabsContent value="events">
          <Events />
        </TabsContent>
        {/* mounted only when opened: the Deco builds its log on request */}
        <TabsContent value="logs">{tab === "logs" && <RouterLogs />}</TabsContent>
      </Tabs>
    </div>
  )
}
