import { Activity, Globe, LayoutDashboard, Router, Settings2, ShieldCheck, ShieldEllipsis, Users, Wifi, type LucideIcon } from "lucide-react"
import type { TKey } from "@/lib/locales"

export const NAV: { to: string; key: TKey; icon: LucideIcon; end?: boolean }[] = [
  { to: "/", key: "nav.dashboard", icon: LayoutDashboard, end: true },
  { to: "/clients", key: "nav.clients", icon: Users },
  { to: "/devices", key: "nav.devices", icon: Router },
  { to: "/wifi", key: "nav.wifi", icon: Wifi },
  { to: "/internet", key: "nav.internet", icon: Globe },
  { to: "/parental", key: "nav.parental", icon: ShieldCheck },
  { to: "/vpn", key: "nav.vpn", icon: ShieldEllipsis },
  { to: "/activity", key: "nav.activity", icon: Activity },
  { to: "/system", key: "nav.system", icon: Settings2 },
]
