import { useState } from "react"
import { Clock, Globe, Moon, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { minutesToTime } from "../../shared/wifi"
import type { Client, ParentalProfile } from "../../shared/types"
import { ApiError, api, useOverview, useParental, useRouterMutation } from "@/lib/api"
import { clientIcon } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { AccountForm } from "@/components/AccountForm"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Meter } from "@/components/Meter"
import { PageHeader } from "@/components/PageHeader"
import { StatusDot } from "@/components/StatusDot"
import { ProfileDialog } from "@/components/parental/ProfileDialog"
import { formatMinutes } from "@/components/parental/format"

const KEY = ["parental"]

function Rule({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto text-right">{value}</span>
    </div>
  )
}

function ProfileCard({
  profile,
  clientsByMac,
  onEdit,
  onRemove,
}: {
  profile: ParentalProfile
  clientsByMac: Map<string, Client>
  onEdit: () => void
  onRemove: () => void
}) {
  const { t } = useI18n()
  const pause = useRouterMutation(api.pauseProfile, KEY)
  const p = profile
  const paused = pause.isPending ? pause.variables.paused : p.paused
  const { workday, weekend } = p.limits
  const limit =
    workday === null && weekend === null
      ? t("parental.no_limit")
      : workday === weekend
        ? t("parental.every_day", { time: formatMinutes(workday!) })
        : [workday !== null && `${t("parental.workdays_short")} ${formatMinutes(workday)}`, weekend !== null && `${t("parental.weekends_short")} ${formatMinutes(weekend)}`].filter(Boolean).join(" · ")
  const online = p.clients.filter((m) => clientsByMac.get(m)?.online).length

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start gap-3">
        <div className="min-w-0 flex-1">
          <CardTitle className="flex items-center gap-2 truncate text-base">
            {p.name}
            {paused && <Badge variant="warning">{t("parental.paused")}</Badge>}
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">{t(p.clients.length === 1 ? "parental.n_devices_one" : "parental.n_devices", { n: p.clients.length, online })}</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {t("parental.internet")}
          <Switch
            checked={!paused}
            disabled={pause.isPending}
            aria-label={paused ? t("parental.resume") : t("parental.pause")}
            onCheckedChange={(on) =>
              pause.mutate(
                { id: p.id, paused: !on },
                {
                  onSuccess: () => toast.success(on ? t("parental.resumed", { name: p.name }) : t("parental.paused_toast", { name: p.name })),
                  onError: (err) => toast.error(t("parental.failed"), { description: errorText(t, err) }),
                },
              )
            }
          />
        </label>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">{t("parental.today")}</span>
            <span className="tabular-nums">{p.todayAllowed !== null ? t("parental.used_of", { used: formatMinutes(p.todayOnline), max: formatMinutes(p.todayAllowed) }) : formatMinutes(p.todayOnline)}</span>
          </div>
          {p.todayAllowed !== null && <Meter value={p.todayOnline / p.todayAllowed} label={t("parental.today")} />}
        </div>
        <div className="space-y-2 border-t pt-3">
          <Rule icon={Clock} label={t("parental.time_limit")} value={limit} />
          <Rule icon={Moon} label={t("parental.bedtime")} value={p.bedtime ? `${minutesToTime(p.bedtime.start)}–${minutesToTime(p.bedtime.end)}` : t("parental.off")} />
          <Rule icon={Globe} label={t("parental.websites")} value={p.websites.length ? t(p.websites.length === 1 ? "parental.n_sites_one" : "parental.n_sites", { n: p.websites.length }) : t("parental.none_blocked")} />
        </div>
        {p.clients.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.clients.map((mac) => {
              const c = clientsByMac.get(mac)
              const Icon = clientIcon(c?.clientType ?? "", c?.wired)
              return (
                <span key={mac} className="inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
                  <StatusDot status={c?.online ? "ok" : "off"} />
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c?.name ?? mac}</span>
                </span>
              )
            })}
          </div>
        )}
        <div className="flex justify-end gap-1 border-t pt-3">
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil className="size-3.5" /> {t("action.edit")}
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-critical-ink" onClick={onRemove}>
            <Trash2 className="size-3.5" /> {t("parental.remove")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default function ParentalPage() {
  const { t } = useI18n()
  const { data, error, isPending } = useParental()
  const overview = useOverview()
  const [editing, setEditing] = useState<{ profile?: ParentalProfile } | null>(null)
  const [removing, setRemoving] = useState<ParentalProfile | null>(null)
  const [changingAccount, setChangingAccount] = useState(false)
  const add = useRouterMutation(api.addProfile, KEY)
  const modify = useRouterMutation(api.modifyProfile, KEY)
  const remove = useRouterMutation(api.removeProfile, KEY)

  const clients = [...(overview.data?.clients ?? [])].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
  const clientsByMac = new Map(clients.map((c) => [c.mac, c]))
  const accountError = error instanceof ApiError && (error.key === "tmp_auth_failed" || error.key === "tmp_account_required")
  const needsAccount = data?.status === "needs_account" || accountError || changingAccount
  const profiles = data?.profiles ?? []
  const full = !!data && profiles.length >= data.maxProfiles
  const ready = data?.status === "ready" && !needsAccount

  const takenBy = (id?: string) => new Map(profiles.filter((p) => p.id !== id).flatMap((p) => p.clients.map((m) => [m, p.name] as const)))

  return (
    <div>
      <PageHeader
        title={t("nav.parental")}
        description={t("parental.description")}
        actions={
          ready && (
            <Button onClick={() => setEditing({})} disabled={full} title={full ? t("parental.full") : undefined}>
              <Plus className="size-4" /> {t("parental.add")}
            </Button>
          )
        }
      />

      {isPending ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      ) : needsAccount ? (
        <Card>
          <CardContent>
            <AccountForm
              initial={data?.account}
              error={accountError ? error : undefined}
              hint={t("parental.account_hint")}
              onDone={() => setChangingAccount(false)}
              onCancel={changingAccount && !accountError ? () => setChangingAccount(false) : undefined}
            />
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent>
            <p className="py-6 text-center text-sm text-critical-ink">{errorText(t, error)}</p>
          </CardContent>
        </Card>
      ) : profiles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <ShieldCheck className="size-10 text-muted-foreground" />
            <div>
              <p className="font-medium">{t("parental.empty_title")}</p>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("parental.empty_hint")}</p>
            </div>
            <Button onClick={() => setEditing({})}>
              <Plus className="size-4" /> {t("parental.add")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {profiles.map((p) => (
            <ProfileCard key={p.id} profile={p} clientsByMac={clientsByMac} onEdit={() => setEditing({ profile: p })} onRemove={() => setRemoving(p)} />
          ))}
        </div>
      )}

      {ready && data?.account && (
        <p className="mt-4 text-xs text-muted-foreground">
          {t("pf.account_in_use", { email: data.account })}{" "}
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setChangingAccount(true)}>
            {t("pf.account_change")}
          </button>
        </p>
      )}

      {editing && (
        <ProfileDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          profile={editing.profile}
          clients={clients}
          takenBy={takenBy(editing.profile?.id)}
          maxWebsites={data?.maxWebsites ?? 32}
          save={(u) => (editing.profile ? modify.mutateAsync({ id: editing.profile.id, u }) : add.mutateAsync(u))}
        />
      )}
      <ConfirmAction
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={t("parental.confirm_remove", { name: removing?.name ?? "" })}
        description={<p>{t("parental.remove_warn")}</p>}
        confirm={t("parental.remove")}
        onConfirm={() => {
          const p = removing
          if (!p) return
          remove.mutate(p.id, {
            onSuccess: () => toast.success(t("parental.removed")),
            onError: (err) => toast.error(t("parental.failed"), { description: errorText(t, err) }),
          })
        }}
      />
    </div>
  )
}
