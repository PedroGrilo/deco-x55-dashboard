import { useNavigate } from "react-router-dom"
import { Languages, LogOut, Monitor, Moon, RefreshCw, Sun } from "lucide-react"
import { useOverview } from "@/lib/api"
import { clientIcon, connectionLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { useTheme } from "@/components/theme"
import { NAV } from "@/components/layout/nav"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"

/** ⌘K launcher: jump to a page or a client, or run a quick action. */
export function CommandPalette({ open, onOpenChange, onLogout }: { open: boolean; onOpenChange: (o: boolean) => void; onLogout: () => void }) {
  const { t, lang, setLang } = useI18n()
  const { setTheme } = useTheme()
  const navigate = useNavigate()
  const overview = useOverview()
  const clients = [...(overview.data?.clients ?? [])].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))

  const run = (fn: () => void) => () => {
    onOpenChange(false)
    fn()
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={t("cmd.title")} description={t("cmd.placeholder")} showCloseButton={false} className="top-[28%] translate-y-0 sm:max-w-xl">
      <CommandInput placeholder={t("cmd.placeholder")} />
      <CommandList className="max-h-[min(420px,60vh)]">
        <CommandEmpty>{t("cmd.empty")}</CommandEmpty>
        <CommandGroup heading={t("cmd.pages")}>
          {NAV.map((n) => (
            <CommandItem key={n.to} value={`page ${t(n.key)}`} onSelect={run(() => navigate(n.to))}>
              <n.icon /> {t(n.key)}
            </CommandItem>
          ))}
        </CommandGroup>
        {clients.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={t("cmd.clients")}>
              {clients.map((c) => {
                const Icon = clientIcon(c.clientType, c.wired)
                return (
                  <CommandItem key={c.mac} value={`client ${c.name} ${c.ip} ${c.mac}`} onSelect={run(() => navigate(`/clients?mac=${encodeURIComponent(c.mac)}`))}>
                    <Icon />
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                      {c.online ? c.ip || connectionLabel(t, c.connectionType, c.wired) : t("common.offline")}
                    </span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </>
        )}
        <CommandSeparator />
        <CommandGroup heading={t("cmd.actions")}>
          <CommandItem value="action refresh atualizar" onSelect={run(() => overview.refetch())}>
            <RefreshCw /> {t("action.refresh")}
          </CommandItem>
          <CommandItem value="action theme light tema claro" onSelect={run(() => setTheme("light"))}>
            <Sun /> {t("cmd.theme_light")}
          </CommandItem>
          <CommandItem value="action theme dark tema escuro" onSelect={run(() => setTheme("dark"))}>
            <Moon /> {t("cmd.theme_dark")}
          </CommandItem>
          <CommandItem value="action theme system tema sistema" onSelect={run(() => setTheme("system"))}>
            <Monitor /> {t("cmd.theme_system")}
          </CommandItem>
          <CommandItem value="action language idioma english português" onSelect={run(() => setLang(lang === "pt" ? "en" : "pt"))}>
            <Languages /> {t("cmd.switch_lang")}
          </CommandItem>
          <CommandItem value="action logout sign out terminar sessão sair" onSelect={run(onLogout)}>
            <LogOut /> {t("action.logout")}
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
