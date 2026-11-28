import { AlertTriangle, Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-ink",
        className,
      )}
      aria-hidden
    >
      {initials || "?"}
    </span>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" | "danger" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs",
        tone === "neutral" && "border-line text-ink-muted",
        tone === "warning" && "border-warning/40 text-warning",
        tone === "danger" && "border-danger/40 text-danger",
      )}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("rn-skeleton rounded-md bg-surface-muted", className)} />;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rn-state-in flex flex-col items-start gap-3 rounded-xl border border-dashed border-line bg-surface px-5 py-8">
      <Inbox className="size-5 text-ink-muted" aria-hidden />
      <div>
        <h2 className="font-serif text-xl">{title}</h2>
        <p className="mt-1 max-w-md text-sm text-ink-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rn-state-in flex flex-col items-start gap-3 rounded-xl border border-danger/30 bg-surface px-5 py-6" role="alert">
      <AlertTriangle className="size-5 text-danger" aria-hidden />
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="mt-1 text-sm text-ink-muted">{message}</p>
      </div>
      {onRetry ? (
        <Button type="button" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function ConflictNotice({
  message,
  onKeep,
  onUseLatest,
}: {
  message: string;
  onKeep?: () => void;
  onUseLatest?: () => void;
}) {
  return (
    <div className="rn-state-in rounded-lg border border-warning/40 bg-surface px-3 py-2 text-sm" role="status">
      <p>{message}</p>
      <div className="mt-2 flex gap-2">
        {onKeep ? (
          <Button type="button" size="sm" variant="primary" onClick={onKeep}>
            Keep mine
          </Button>
        ) : null}
        {onUseLatest ? (
          <Button type="button" size="sm" onClick={onUseLatest}>
            Use latest
          </Button>
        ) : null}
      </div>
    </div>
  );
}
