import { cn } from "@/lib/utils"

export type Status = "ok" | "warn" | "bad" | "off"

export function StatusDot({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        status === "ok" && "bg-success",
        status === "warn" && "bg-warning",
        status === "bad" && "bg-critical",
        status === "off" && "bg-muted-foreground/45",
        className,
      )}
    />
  )
}
