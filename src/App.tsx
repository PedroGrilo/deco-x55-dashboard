import { Suspense, lazy, useEffect } from "react"
import { Navigate, Route, Routes } from "react-router-dom"
import { useSession } from "@/lib/api"
import { AppShell } from "@/components/layout/AppShell"
import { Spinner } from "@/components/spinner"

// One chunk per page: the login screen and the first page don't pay for charts and dialogs they don't show.
const pages = {
  dashboard: () => import("@/pages/Dashboard"),
  clients: () => import("@/pages/Clients"),
  devices: () => import("@/pages/Devices"),
  wifi: () => import("@/pages/Wifi"),
  internet: () => import("@/pages/Internet"),
  parental: () => import("@/pages/Parental"),
  vpn: () => import("@/pages/Vpn"),
  activity: () => import("@/pages/Activity"),
  system: () => import("@/pages/System"),
}
const LoginPage = lazy(() => import("@/pages/Login"))
const DashboardPage = lazy(pages.dashboard)
const ClientsPage = lazy(pages.clients)
const DevicesPage = lazy(pages.devices)
const WifiPage = lazy(pages.wifi)
const InternetPage = lazy(pages.internet)
const ParentalPage = lazy(pages.parental)
const VpnPage = lazy(pages.vpn)
const ActivityPage = lazy(pages.activity)
const SystemPage = lazy(pages.system)

/** Once signed in and idle, fetch the other pages so switching between them is instant. */
function usePrefetchPages(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const id = setTimeout(() => Object.values(pages).forEach((load) => void load().catch(() => {})), 1500)
    return () => clearTimeout(id)
  }, [enabled])
}

export default function App() {
  const session = useSession()
  usePrefetchPages(!!session.data?.authenticated)

  if (session.isPending) {
    return (
      <div className="grid h-dvh place-items-center text-muted-foreground">
        <Spinner />
      </div>
    )
  }

  if (!session.data?.authenticated) {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="*" element={<LoginPage defaultHost={session.data?.defaultHost ?? "192.168.1.254"} allowDemo={session.data?.allowDemo ?? true} lockHost={session.data?.lockHost} />} />
        </Routes>
      </Suspense>
    )
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="devices" element={<DevicesPage />} />
        <Route path="wifi" element={<WifiPage />} />
        <Route path="internet" element={<InternetPage />} />
        <Route path="parental" element={<ParentalPage />} />
        <Route path="vpn" element={<VpnPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="system" element={<SystemPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
