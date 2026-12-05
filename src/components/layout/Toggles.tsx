import { Check, Languages, Monitor, Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/theme"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export function ThemeMenu() {
  const { theme, setTheme } = useTheme()
  const { t } = useI18n()
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor
  const items = [
    { v: "light", icon: Sun, label: t("theme.light") },
    { v: "dark", icon: Moon, label: t("theme.dark") },
    { v: "system", icon: Monitor, label: t("theme.system") },
  ] as const
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("theme.label")}>
          <Icon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        {items.map((i) => (
          <DropdownMenuItem key={i.v} onClick={() => setTheme(i.v)}>
            <i.icon /> {i.label}
            {theme === i.v && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function LangMenu() {
  const { lang, setLang, t } = useI18n()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs font-medium uppercase" aria-label={t("lang.label")}>
          <Languages className="size-4" />
          {lang}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuItem onClick={() => setLang("pt")}>
          Português (PT) {lang === "pt" && <Check className="ml-auto" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setLang("en")}>
          English {lang === "en" && <Check className="ml-auto" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
