import { useState } from "react"
import { Plus, ShieldEllipsis } from "lucide-react"
import { toast } from "sonner"
import type { VpnServer, VpnType } from "../../shared/types"
import { ApiError, api, useOverview, useRouterMutation, useVpn } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AccountForm } from "@/components/AccountForm"
import { ConfirmAction } from "@/components/ConfirmAction"
import { CopyButton } from "@/components/copy-button"
import { PageHeader } from "@/components/PageHeader"
import { ClientPanel } from "@/components/vpn/ClientPanel"
import { ServerCard } from "@/components/vpn/ServerCard"
import { ServerDialog } from "@/components/vpn/ServerDialog"
import { vpnTypeKey } from "@/components/vpn/format"

const KEY = ["vpn"]

function Unavailable({ text }: { text: string }) {
  return (
    <Card>
      <CardContent>
        <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
      </CardContent>
    </Card>
  )
}

export default function VpnPage() {
  const { t } = useI18n()
  const { data, error, isPending } = useVpn()
  const overview = useOverview()
  const [tab, setTab] = useState("server")
  const [editing, setEditing] = useState<{ type: VpnType; server?: VpnServer } | null>(null)
  const [removing, setRemoving] = useState<VpnServer | null>(null)
  const [changingAccount, setChangingAccount] = useState(false)
  const add = useRouterMutation(api.addVpnServer, KEY)
  const modify = useRouterMutation(api.modifyVpnServer, KEY)
  const remove = useRouterMutation(api.removeVpnServer, KEY)

  const accountError = error instanceof ApiError && (error.key === "tmp_auth_failed" || error.key === "tmp_account_required")
  const needsAccount = data?.status === "needs_account" || accountError || changingAccount
  const ready = data?.status === "ready" && !needsAccount
  const server = data?.server
  const clients = [...(overview.data?.clients ?? [])].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))

  const addMenu = server && server.available.length > 0 && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <Plus className="size-4" /> {t("vpn.server_add")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {server.available.map((type) => (
          <DropdownMenuItem key={type} onSelect={() => setEditing({ type })}>
            {t(vpnTypeKey(type))}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div>
      <PageHeader title={t("nav.vpn")} description={t("vpn.description")} actions={ready && tab === "server" && server?.servers.length ? addMenu : undefined} />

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
              hint={t("vpn.account_hint")}
              onDone={() => setChangingAccount(false)}
              onCancel={changingAccount && !accountError ? () => setChangingAccount(false) : undefined}
            />
          </CardContent>
        </Card>
      ) : error || !data ? (
        <Card>
          <CardContent>
            <p className="py-6 text-center text-sm text-critical-ink">{errorText(t, error)}</p>
          </CardContent>
        </Card>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4">
            <TabsTrigger value="server">{t("vpn.tab_server")}</TabsTrigger>
            <TabsTrigger value="client">{t("vpn.tab_client")}</TabsTrigger>
          </TabsList>

          <TabsContent value="server" className="space-y-4">
            {!server ? (
              <Unavailable text={t("err.not_supported")} />
            ) : (
              <>
                {server.address && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span>{t("vpn.address", { address: server.address })}</span>
                    <CopyButton value={server.address} size="sm" className="size-6 text-muted-foreground hover:text-foreground" aria-label={t("action.copy")} />
                    <span className="w-full text-xs text-muted-foreground">{t("vpn.address_hint")}</span>
                  </div>
                )}
                {server.servers.length === 0 ? (
                  <Card>
                    <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                      <ShieldEllipsis className="size-10 text-muted-foreground" />
                      <div>
                        <p className="font-medium">{t("vpn.server_empty_title")}</p>
                        <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("vpn.server_empty_hint")}</p>
                      </div>
                      {addMenu}
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {server.servers.map((s) => (
                      <ServerCard key={s.type} server={s} onEdit={() => setEditing({ type: s.type, server: s })} onRemove={() => setRemoving(s)} />
                    ))}
                  </div>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="client">{data.client ? <ClientPanel client={data.client} clients={clients} /> : <Unavailable text={t("err.not_supported")} />}</TabsContent>
        </Tabs>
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
        <ServerDialog
          type={editing.type}
          server={editing.server}
          onOpenChange={(o) => !o && setEditing(null)}
          save={(u) => (editing.server ? modify.mutateAsync(u) : add.mutateAsync(u))}
        />
      )}
      <ConfirmAction
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={t("vpn.server_remove_confirm", { name: removing?.name ?? "" })}
        description={<p>{t("vpn.server_remove_warn")}</p>}
        confirm={t("vpn.server_remove")}
        onConfirm={() => {
          const s = removing
          if (s) remove.mutate(s.type, { onSuccess: () => toast.success(t("vpn.server_removed")), onError: (err) => toast.error(t("vpn.failed"), { description: errorText(t, err) }) })
        }}
      />
    </div>
  )
}
