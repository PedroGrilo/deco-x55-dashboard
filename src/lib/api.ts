import { useSyncExternalStore } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { LogsResponse, Overview, SessionInfo, WifiUpdate } from "../../shared/types"

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** stable error id from the server, used to translate the message */
    public key?: string,
    public params?: Record<string, string | number>,
  ) {
    super(message)
  }
}

async function http<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const hasBody = init?.json !== undefined
  let res: Response
  try {
    res = await fetch(path, {
      method: init?.method ?? (hasBody ? "POST" : "GET"),
      // Mutations always go out as JSON: the server rejects anything else (CSRF guard).
      headers: hasBody || init?.method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(init.json) : init?.method === "POST" ? "{}" : undefined,
      credentials: "same-origin",
    })
  } catch {
    throw new ApiError("Network error", 0, "network")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? `HTTP ${res.status}`, res.status, data.key, data.params)
  return data as T
}

export const api = {
  session: () => http<SessionInfo>("/api/session"),
  login: (host: string, password: string) => http<{ ok: true }>("/api/login", { json: { host, password } }),
  logout: () => http("/api/logout", { method: "POST" }),
  overview: () => http<Overview>("/api/overview"),
  logs: () => http<LogsResponse>("/api/logs"),
  wifi: (u: WifiUpdate) => http("/api/wifi", { json: u }),
  reboot: (macs?: string[]) => http("/api/reboot", { json: { macs } }),
  raw: (path: string, payload: unknown) => http<{ result: unknown }>("/api/raw", { json: { path, payload } }),
}

// ---- Rolling history of totals, kept for the whole browser session --------

export interface Sample {
  t: number
  down: number
  up: number
  cpu?: number
  mem?: number
  clients: number
}

const MAX_SAMPLES = 360
let samples: Sample[] = []
const listeners = new Set<() => void>()

function pushSample(o: Overview) {
  if (samples.length && samples[samples.length - 1].t === o.fetchedAt) return
  const online = o.clients.filter((c) => c.online)
  samples = [
    ...samples.slice(-(MAX_SAMPLES - 1)),
    {
      t: o.fetchedAt,
      down: online.reduce((s, c) => s + c.downSpeed, 0),
      up: online.reduce((s, c) => s + c.upSpeed, 0),
      cpu: o.performance?.cpu,
      mem: o.performance?.mem,
      clients: online.length,
    },
  ]
  listeners.forEach((l) => l())
}

export function resetHistory() {
  samples = []
  listeners.forEach((l) => l())
}

export function useHistory() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => samples,
  )
}

// ---- Settings (per browser) -------------------------------------------------

const REFRESH_CHOICES = [3000, 5000, 10000, 30000]

export function getRefreshMs() {
  try {
    const v = Number(localStorage.getItem("refreshMs"))
    return REFRESH_CHOICES.includes(v) ? v : 5000
  } catch {
    return 5000
  }
}

// ---- Hooks --------------------------------------------------------------------

const noRetryOnAuth = (count: number, err: unknown) => !(err instanceof ApiError && (err.status === 401 || err.status === 429)) && count < 2

export function useSession() {
  return useQuery({ queryKey: ["session"], queryFn: api.session, staleTime: 30_000 })
}

export function useOverview() {
  return useQuery({
    queryKey: ["overview"],
    queryFn: async () => {
      const o = await api.overview()
      pushSample(o)
      return o
    },
    refetchInterval: getRefreshMs(),
    refetchIntervalInBackground: false,
    retry: noRetryOnAuth,
  })
}

/** Router system log: built on demand by the Deco, so only fetched when asked for. */
export function useLogs(enabled: boolean) {
  return useQuery({ queryKey: ["logs"], queryFn: api.logs, enabled, staleTime: 60_000, retry: noRetryOnAuth })
}

export function useWifiMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.wifi,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["overview"] }),
  })
}
