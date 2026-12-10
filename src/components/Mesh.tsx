import { useState } from "react"
import { Cable, MapPin, MoreHorizontal, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { DecoNode, DecoRoom } from "../../shared/types"
import { ROOMS, ROOM_NAME_MAX } from "../../shared/mesh"
import { ApiError, api, useClientMesh, useMesh, useRouterMutation } from "@/lib/api"
import { errorText, isKey, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { AccountForm } from "@/components/AccountForm"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"

const isAccountError = (e: unknown) => e instanceof ApiError && (e.key === "tmp_auth_failed" || e.key === "tmp_account_required")

/** "living_room" -> "Sala", in the dashboard's language. */
export function useRoomLabel() {
  const { t } = useI18n()
  return (room: string) => (isKey(`room.${room}`) ? t(`room.${room}` as never) : room.replace(/_/g, " "))
}

/** Pick the room a Deco is in, from the Deco app's list or a name of your own. */
function RoomDialog({ node, onOpenChange }: { node: DecoNode; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  const label = useRoomLabel()
  const save = useRouterMutation(api.setNodeRoom, ["mesh"])
  const known = node.room && (ROOMS as string[]).includes(node.room) ? (node.room as DecoRoom) : null
  const [room, setRoom] = useState<DecoRoom>(known ?? (node.room ? "custom" : "living_room"))
  const [custom, setCustom] = useState(known ? "" : node.name)
  const name = custom.trim()
  const ok = room !== "custom" || (name.length > 0 && name.length <= ROOM_NAME_MAX)

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!ok || save.isPending) return
            save.mutate(
              { mac: node.mac, u: room === "custom" ? { room, custom: name } : { room } },
              {
                onSuccess: () => {
                  toast.success(t("mesh.room_saved", { room: room === "custom" ? name : label(room) }))
                  onOpenChange(false)
                },
                onError: (err) => toast.error(t("net.save_failed"), { description: errorText(t, err) }),
              },
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("mesh.room_title", { name: node.name })}</DialogTitle>
            <DialogDescription>{t("mesh.room_hint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="room">{t("mesh.room")}</Label>
            <Select value={room} onValueChange={(v) => setRoom(v as DecoRoom)} disabled={save.isPending}>
              <SelectTrigger id="room" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROOMS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {label(r)}
                  </SelectItem>
                ))}
                <SelectItem value="custom">{t("mesh.room_custom")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {room === "custom" && (
            <div className="space-y-2">
              <Label htmlFor="room-name">{t("mesh.room_name")}</Label>
              <Input id="room-name" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={ROOM_NAME_MAX} disabled={save.isPending} autoFocus required />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={!ok || save.isPending}>
              {save.isPending && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The "…" menu on a Deco's card: change its room, or take a satellite out of the network. */
export function NodeMenu({ node }: { node: DecoNode }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const remove = useRouterMutation(api.removeNode, ["mesh"])
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-8" aria-label={t("mesh.more")} title={t("mesh.more")} disabled={remove.isPending}>
            {remove.isPending ? <Spinner size="sm" /> : <MoreHorizontal className="size-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <MapPin className="size-4" /> {t("mesh.room_action")}
          </DropdownMenuItem>
          {node.role !== "master" && (
            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(true)}>
              <Trash2 className="size-4" /> {t("mesh.remove")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {editing && <RoomDialog node={node} onOpenChange={setEditing} />}
      <ConfirmAction
        open={removing}
        onOpenChange={setRemoving}
        destructive
        title={t("mesh.remove_confirm", { name: node.name })}
        description={
          <>
            <p>{t("mesh.remove_warn_1")}</p>
            <p>{t("mesh.remove_warn_2")}</p>
          </>
        }
        confirm={t("mesh.remove")}
        onConfirm={() =>
          remove.mutate(node.mac, {
            onSuccess: () => toast.success(t("mesh.removed", { name: node.name })),
            onError: (err) => toast.error(t("mesh.remove_failed"), { description: errorText(t, err) }),
          })
        }
      />
    </>
  )
}

/** New Decos plugged in by cable join the network on their own (the app's "Quick Wired Setup"). */
export function WiredAddCard() {
  const { t } = useI18n()
  const q = useMesh()
  const save = useRouterMutation(api.setWiredAutoAdd, ["mesh"])
  const accountError = isAccountError(q.error)
  const data = q.data
  // A Deco without the option says nothing worth a card.
  if (data?.status === "ready" && data.wiredAutoAdd === null) return null
  return (
    <SettingsCard icon={Cable} title={t("mesh.add_title")} className="mt-4" extra={save.isPending && <Spinner size="sm" />}>
      {q.isPending ? (
        <Skeleton className="h-12" />
      ) : data?.status === "needs_account" || accountError ? (
        <AccountForm hint={t("mesh.account_hint")} error={accountError ? q.error : undefined} onDone={() => {}} />
      ) : q.error ? (
        <p className="text-sm text-critical-ink">{errorText(t, q.error)}</p>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{t("mesh.wired_auto")}</div>
              <div className="text-xs text-muted-foreground">{t("mesh.wired_auto_hint")}</div>
            </div>
            <Switch
              checked={!!data?.wiredAutoAdd}
              disabled={save.isPending}
              aria-label={t("mesh.wired_auto")}
              onCheckedChange={(v) =>
                save.mutate(v, {
                  onSuccess: () => toast.success(t(v ? "mesh.wired_auto_on" : "mesh.wired_auto_off")),
                  onError: (err) => toast.error(t("net.save_failed"), { description: errorText(t, err) }),
                })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("mesh.add_wireless_hint")}</p>
        </div>
      )}
    </SettingsCard>
  )
}

/** In a client's detail panel: pin it to one Deco, or stop it from moving between Decos. */
export function ClientMeshSection({ mac, nodes }: { mac: string; nodes: DecoNode[] }) {
  const { t } = useI18n()
  const q = useClientMesh(mac)
  const save = useRouterMutation(api.setClientMesh, ["client-mesh"])
  const data = q.data
  if (q.isPending) return <Skeleton className="mt-4 h-20" />
  if (isAccountError(q.error) || data?.status === "needs_account" || q.error || !data || data.status !== "ready") return null
  if (data.roaming === null && data.preferredNode === undefined) return null
  const apply = (u: Parameters<typeof api.setClientMesh>[0]["u"]) =>
    save.mutate({ mac, u }, { onError: (err) => toast.error(t("net.save_failed"), { description: errorText(t, err) }), onSuccess: () => toast.success(t("mesh.client_saved")) })

  return (
    <div className="mt-4 space-y-3 rounded-xl border p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {t("mesh.client_title")} {save.isPending && <Spinner size="sm" />}
      </div>
      {data.preferredNode !== undefined && (
        <div className="space-y-1.5">
          <Label htmlFor="pref-node" className="text-sm">
            {t("mesh.preferred")}
          </Label>
          <Select value={data.preferredNode ?? "auto"} onValueChange={(v) => apply({ preferredNode: v === "auto" ? null : v })} disabled={save.isPending}>
            <SelectTrigger id="pref-node" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t("mesh.preferred_auto")}</SelectItem>
              {nodes.map((n) => (
                <SelectItem key={n.mac} value={n.mac}>
                  {n.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("mesh.preferred_hint")}</p>
        </div>
      )}
      {data.roaming !== null && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm">{t("mesh.roaming")}</div>
            <div className="text-xs text-muted-foreground">{t("mesh.roaming_hint")}</div>
          </div>
          <Switch checked={data.roaming} disabled={save.isPending} aria-label={t("mesh.roaming")} onCheckedChange={(v) => apply({ roaming: v })} />
        </div>
      )}
    </div>
  )
}
