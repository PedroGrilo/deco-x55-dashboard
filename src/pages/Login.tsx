import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { AlertCircle, Lock, Router } from "lucide-react"
import { api } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BrandMark } from "@/components/layout/BrandMark"
import { LangMenu, ThemeMenu } from "@/components/layout/Toggles"
import { ShimmerText } from "@/components/shimmer-text"
import { Spinner } from "@/components/spinner"

export default function LoginPage({ defaultHost, allowDemo = true, lockHost = false }: { defaultHost: string; allowDemo?: boolean; lockHost?: boolean }) {
  const qc = useQueryClient()
  const { t } = useI18n()
  const [host, setHost] = useState(() => {
    try {
      return lockHost ? defaultHost : localStorage.getItem("lastHost") || defaultHost
    } catch {
      return defaultHost
    }
  })
  const [password, setPassword] = useState("")
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(false)
  const isDemo = host.trim().toLowerCase() === "demo"

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await api.login(host, password)
      try {
        localStorage.setItem("lastHost", host)
      } catch {
        /* storage blocked */
      }
      await qc.invalidateQueries({ queryKey: ["session"] })
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative grid min-h-dvh place-items-center px-4">
      <div className="absolute top-3 right-3 flex items-center gap-1">
        <LangMenu />
        <ThemeMenu />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <BrandMark className="size-11" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Deco Network</h1>
            <p className="text-sm text-muted-foreground">{t("login.subtitle")}</p>
          </div>
        </div>

        <form onSubmit={submit} className="glass space-y-4 rounded-2xl p-6">
          <div className="space-y-2">
            <Label htmlFor="host">{t("login.host")}</Label>
            <div className="relative">
              <Router className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="host" value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.254" className="pl-9 font-mono text-sm" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={255} readOnly={lockHost && !isDemo} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">{t("common.password")}</Label>
            <div className="relative">
              <Lock className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isDemo ? t("login.password_demo") : t("login.password_placeholder")}
                className="pl-9"
                disabled={isDemo}
                autoComplete="current-password"
                maxLength={128}
                autoFocus
              />
            </div>
          </div>

          {error !== null && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-critical/10 px-3 py-2 text-sm text-critical-ink">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{errorText(t, error)}</span>
            </div>
          )}

          <Button type="submit" className="w-full" disabled={loading || (!isDemo && !password)}>
            {loading ? (
              <>
                <Spinner size="sm" />
                <ShimmerText delay={0}>{t("login.connecting")}</ShimmerText>
              </>
            ) : (
              t("login.submit")
            )}
          </Button>
        </form>

        <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
          {t("login.hint")}
          {allowDemo && (
            <>
              <br />
              {t("login.demo_before")}{" "}
              <button type="button" onClick={() => setHost("demo")} className="font-mono text-foreground underline-offset-2 hover:underline">
                demo
              </button>{" "}
              {t("login.demo_after")}
            </>
          )}
        </p>
      </div>
    </div>
  )
}
