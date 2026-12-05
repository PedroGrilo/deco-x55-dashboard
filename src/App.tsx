import { Navigate, Route, Routes } from "react-router-dom"
import { useSession } from "@/lib/api"
import { AppShell } from "@/components/layout/AppShell"
import { Spinner } from "@/components/spinner"
import LoginPage from "@/pages/Login"
import DashboardPage from "@/pages/Dashboard"
import ClientsPage from "@/pages/Clients"
import DevicesPage from "@/pages/Devices"
import WifiPage from "@/pages/Wifi"
import InternetPage from "@/pages/Internet"
import ActivityPage from "@/pages/Activity"
import SystemPage from "@/pages/System"

export default function App() {
  const session = useSession()

  if (session.isPending) {
    return (
      <div className="grid h-dvh place-items-center text-muted-foreground">
        <Spinner />
      </div>
    )
  }

  if (!session.data?.authenticated) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage defaultHost={session.data?.defaultHost ?? "192.168.1.254"} allowDemo={session.data?.allowDemo ?? true} lockHost={session.data?.lockHost} />} />
      </Routes>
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
        <Route path="activity" element={<ActivityPage />} />
        <Route path="system" element={<SystemPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
