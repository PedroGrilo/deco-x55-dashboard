import { Link } from "react-router-dom"
import { ArrowDown, ArrowUp, Globe, Router, Users } from "lucide-react"
import type { DecoNode, WanInfo } from "../../shared/types"
import { bandLabel, formatRate, signalLabel } from "@/lib/format"
import { useI18n, type TFn } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { StatusDot } from "./StatusDot"

interface TreeNode {
  node: DecoNode
  children: TreeNode[]
}

function buildTree(nodes: DecoNode[]): TreeNode | null {
  const master = nodes.find((n) => n.role === "master") ?? nodes[0]
  if (!master) return null
  const map = new Map<string, TreeNode>(nodes.map((n) => [n.mac, { node: n, children: [] }]))
  for (const n of nodes) {
    if (n === master) continue
    const parent = (n.parentMac && n.parentMac !== n.mac && map.get(n.parentMac)) || map.get(master.mac)!
    parent.children.push(map.get(n.mac)!)
  }
  return map.get(master.mac)!
}

function backhaulText(t: TFn, n: DecoNode) {
  if (n.role === "master") return t("topo.gateway")
  if (n.backhaul.includes("wired")) return "Ethernet"
  const band = n.backhaul.map((b) => bandLabel(t, b)).join(" + ") || "Mesh"
  const sig = Object.values(n.signal)[0]
  return sig ? `${band} · ${signalLabel(t, sig)}` : band
}

const wire = "bg-muted-foreground/40"

function NodeCard({ node }: { node: DecoNode }) {
  const { t } = useI18n()
  return (
    <Link
      to="/devices"
      className="glass group relative z-10 flex w-44 flex-col items-center gap-2 rounded-xl px-3 py-3 text-center transition hover:border-brand/50"
    >
      <div className={cn("relative grid size-10 place-items-center rounded-full", node.role === "master" ? "bg-brand/14 text-brand" : "bg-muted text-foreground/80")}>
        <Router className="size-5" />
        <StatusDot status={node.online ? "ok" : "off"} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-surface" />
      </div>
      <div className="min-w-0 max-w-full">
        <div className="truncate text-sm font-medium">{node.name}</div>
        <div className="truncate text-[11px] text-muted-foreground">{backhaulText(t, node)}</div>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular">
        <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
          <Users className="size-3" />
          {node.clientCount}
        </span>
        {node.online && (
          <span className="flex items-center gap-0.5">
            <ArrowDown className="size-3" />
            {formatRate(node.downSpeed ?? 0)}
          </span>
        )}
      </div>
    </Link>
  )
}

function Branch({ tree }: { tree: TreeNode }) {
  return (
    <div className="flex flex-col items-center">
      <NodeCard node={tree.node} />
      {tree.children.length > 0 && (
        <>
          <div className={cn("h-6 w-px", wire)} />
          <div className="flex">
            {tree.children.map((child, i) => {
              const wired = child.node.backhaul.includes("wired")
              return (
                <div key={child.node.mac} className="relative flex flex-col items-center px-3">
                  {i > 0 && <div className={cn("absolute top-0 left-0 h-px w-1/2", wire)} />}
                  {i < tree.children.length - 1 && <div className={cn("absolute top-0 right-0 h-px w-1/2", wire)} />}
                  {/* solid = cable, dashed = wireless backhaul */}
                  <div className={cn("h-8", wired ? cn("w-px", wire) : "w-0 border-l-2 border-dashed border-brand/70")} />
                  <Branch tree={child} />
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

export function Topology({ nodes, wan, up }: { nodes: DecoNode[]; wan: WanInfo | null; up?: number }) {
  const { t } = useI18n()
  const tree = buildTree(nodes)
  if (!tree) return <div className="py-10 text-center text-sm text-muted-foreground">{t("topo.empty")}</div>
  const hasWireless = nodes.some((n) => n.role !== "master" && !n.backhaul.includes("wired"))
  const hasWired = nodes.some((n) => n.role !== "master" && n.backhaul.includes("wired"))
  return (
    <div>
      <div className="flex justify-center overflow-x-auto py-2">
        <div className="flex flex-col items-center">
          <div className="glass flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
            <Globe className={cn("size-4", wan?.connected ? "text-success-ink" : "text-muted-foreground")} />
            <span className="font-medium">Internet</span>
            <span className="font-mono text-muted-foreground">{wan?.ip || "—"}</span>
            {up !== undefined && wan?.connected && (
              <span className="flex items-center gap-0.5 text-muted-foreground tabular">
                <ArrowUp className="size-3" />
                {formatRate(up)}
              </span>
            )}
          </div>
          <div className={cn("h-6 w-0.5", wan?.connected ? "bg-success" : wire)} />
          <Branch tree={tree} />
        </div>
      </div>
      {(hasWired || hasWireless) && (
        <div className="mt-3 flex justify-center gap-4 text-[11px] text-muted-foreground">
          {hasWireless && (
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-5 border-t-2 border-dashed border-brand/70" /> {t("topo.wireless")}
            </span>
          )}
          {hasWired && (
            <span className="flex items-center gap-1.5">
              <span className={cn("h-px w-5", wire)} /> {t("topo.wired")}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
