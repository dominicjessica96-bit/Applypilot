import * as React from "react";
import { Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "border-line-strong bg-surface flex flex-col items-center rounded-md border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      <span className="bg-paper-100 text-muted grid size-12 place-items-center rounded-full">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="text-heading mt-4 text-base font-medium">{title}</p>
      {description ? (
        <p className="text-muted mt-1 max-w-sm text-sm">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
