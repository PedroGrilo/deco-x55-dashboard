import { Suspense, useEffect, useState } from "react"
import { NavLink, Outlet, useLocation } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { useHotkeys } from "react-hotkeys-hook"
import { LogOut, Menu, RefreshCw, Search } from "lucide-react"
import { ApiError, api, resetHistory, useOverview, useSession } from "@/lib/api"
import { formatClock, formatMs } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { CommandPalette } from "@/components/CommandPalette"
import { Kbd } from "@/components/kbd"
import { StatusDot } from "@/components/StatusDot"
import { DemoBanner } from "@/components/DemoBanner"
import { UpdateBanner } from "@/components/UpdateBanner"
import { WhatsNew } from "@/components/WhatsNew"
import { BrandMark } from "./BrandMark"
import { NAV } from "./nav"
import { LangMenu, ThemeMenu } from "./Toggles"

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

function Sidebar({ onNavigate, onShowChanges }: { onNavigate?: () => void; onShowChanges: () => void }) {
  const { data } = useOverview()
  const session = useSession()
  const { t } = useI18n()
  const online = data?.clients.filter((c) => c.online).length
  const updates = data?.nodes.filter((n) => n.newVersion).length ?? 0
  const ms = data?.latency?.targets.map((x) => x.ms).filter((x): x is number => x !== null)
  const best = ms?.length ? Math.min(...ms) : null
  const wanUp = data?.wan ? data.wan.connected : undefined

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 px-5">
        <BrandMark className="size-7" />
        <div className="text-sm font-semibold">Deco Network</div>
      </div>
      <nav className="mt-2 flex flex-1 flex-col gap-0.5 px-3">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors",
                "hover:bg-accent/70 hover:text-foreground",
                isActive && "bg-accent text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]",
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={cn("size-4", isActive && "text-brand")} />
                <span className="flex-1">{t(item.key)}</span>
                {item.to === "/clients" && online !== undefined && <span className="tabular text-xs text-muted-foreground">{online}</span>}
                {item.to === "/devices" && updates > 0 && <span className="size-1.5 rounded-full bg-brand" title={t("devices.update_available")} />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="glass m-3 rounded-xl p-3 text-xs">
        <div className="flex items-center gap-2 font-medium">
          <StatusDot status={wanUp ? "ok" : wanUp === false ? "bad" : "off"} />
          {wanUp ? t("wan.online") : wanUp === false ? t("wan.offline") : data ? t("nav.internet") : t("common.loading")}
          {best !== null && <span className="ml-auto tabular font-normal text-muted-foreground">{formatMs(best)}</span>}
        </div>
        <div className="mt-1 truncate font-mono text-muted-foreground">{data?.wan?.ip || "—"}</div>
      </div>
      {session.data?.version && (
        <div className="mx-5 mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <button type="button" onClick={onShowChanges} className="font-mono underline-offset-4 hover:text-foreground hover:underline" title={t("whatsnew.title")}>
            v{session.data.version}
          </button>
          {session.data.update && (
            <a href={session.data.update.url} target="_blank" rel="noopener" className="font-medium text-brand underline-offset-4 hover:underline">
              {t("update.available", { version: session.data.update.version })}
            </a>
          )}
        </div>
      )}
    </div>
  )
}

export function AppShell() {
  const qc = useQueryClient()
  const session = useSession()
  const overview = useOverview()
  const { t, locale } = useI18n()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [changesOpen, setChangesOpen] = useState(false)
  const location = useLocation()
  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))
  const expired = overview.error instanceof ApiError && overview.error.status === 401

  useHotkeys("mod+k", () => setPaletteOpen((o) => !o), { enableOnFormTags: true, preventDefault: true })

  // Server restarted or session expired -> back to login.
  useEffect(() => {
    if (expired) qc.invalidateQueries({ queryKey: ["session"] })
  }, [expired, qc])

  async function logout() {
    await api.logout().catch(() => {})
    resetHistory()
    // Keep the session query itself: the app is subscribed to it, and refetching it is what brings back the login screen.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" })
    await qc.refetchQueries({ queryKey: ["session"] })
  }

  return (
    <div className="flex min-h-dvh">
      <aside className="glass-bar sticky top-0 hidden h-dvh w-60 shrink-0 border-r lg:block">
        <Sidebar onShowChanges={() => setChangesOpen(true)} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetTitle className="sr-only">{t("nav.menu")}</SheetTitle>
          <Sidebar
            onNavigate={() => setMobileOpen(false)}
            onShowChanges={() => {
              setMobileOpen(false)
              setChangesOpen(true)
            }}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <DemoBanner />
        <UpdateBanner />
        <header className="glass-bar sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4 md:px-6">
          <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label={t("nav.menu")}>
            <Menu className="size-5" />
          </Button>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden text-muted-foreground sm:inline">Deco</span>
            <span className="hidden text-muted-foreground/50 sm:inline">/</span>
            <span className="truncate font-medium">{current ? t(current.key) : t("nav.dashboard")}</span>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            {session.data?.demo && (
              <Badge variant="brand" className="mr-1 hidden sm:inline-flex">
                {t("shell.demo")}
              </Badge>
            )}
            {overview.error !== null && !expired && (
              <Badge variant="critical" className="mr-1 max-w-56 truncate" title={errorText(t, overview.error)}>
                {t("shell.connection_error")}
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              className="mr-1 hidden h-8 w-52 justify-start gap-2 px-2.5 font-normal text-muted-foreground md:flex"
              onClick={() => setPaletteOpen(true)}
            >
              <Search className="size-4" />
              <span className="flex-1 text-left">{t("cmd.search")}</span>
              <Kbd keys={isMac ? ["cmd", "K"] : ["ctrl", "K"]} />
            </Button>
            <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setPaletteOpen(true)} aria-label={t("cmd.search")}>
              <Search className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => overview.refetch()}
              aria-label={t("action.refresh")}
              title={overview.data ? t("shell.updated_at", { time: formatClock(overview.data.fetchedAt, locale) }) : undefined}
            >
              <RefreshCw className={cn("size-4", overview.isFetching && "animate-spin")} />
            </Button>
            <LangMenu />
            <ThemeMenu />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="ml-1 h-8 gap-2 font-mono text-xs">
                  <StatusDot status={overview.data && !overview.error ? "ok" : overview.error ? "bad" : "off"} />
                  <span className="hidden sm:inline">{session.data?.host?.replace(/^https?:\/\//, "")}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="text-xs text-muted-foreground">{t("shell.connected_to")}</div>
                  <div className="truncate font-mono text-sm">{session.data?.host}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout} variant="destructive">
                  <LogOut /> {t("action.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6 lg:py-8">
          {/* Pages are loaded on first visit; keep the shell up meanwhile. */}
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <WhatsNew open={changesOpen} onOpenChange={setChangesOpen} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onLogout={logout} />
    </div>
  )
}
