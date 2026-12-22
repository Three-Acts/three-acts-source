import { useId } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import type { SiteUsageState } from "../../hooks/use-site-usage";
import { cn } from "../../lib/class-names";
import { usageMeters, type UsageMeter } from "../../lib/usage";
import { ScrollArea } from "../atoms";
import { EditorSection } from "../editor";
import { ContentStatus } from "../site-content/content-status";

/** How much of its limits a site uses, and what to do before one is reached. */
export function UsageSettings({ usage: { reload, state, value } }: { usage: SiteUsageState }) {
  if (!value) {
    return (
      <div className="p-4">
        <ContentStatus failure={state === "failed" ? { message: "Usage couldn’t be loaded. Check your connection and try again." } : undefined} label="Loading usage…" onRetry={reload} />
      </div>
    );
  }
  return (
    <ScrollArea className="min-h-0 flex-1">
      <EditorSection title="This website">
        <div className="grid max-w-160 gap-6">{usageMeters(value).map((meter) => <Meter key={meter.label} {...meter} />)}</div>
      </EditorSection>
    </ScrollArea>
  );
}

function Meter({ advice, help, label, level, percent, used }: UsageMeter) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-cms-text" id={id}>{label}</span>
        <span className="tabular-nums text-cms-muted">{used}</span>
      </div>
      <div
        aria-labelledby={id} aria-valuemax={100} aria-valuemin={0} aria-valuenow={percent} aria-valuetext={`${used}, ${percent}%`}
        className="h-1.5 overflow-hidden rounded-full border border-transparent bg-cms-raised forced-colors:border-[CanvasText]" role="meter"
      >
        <div
          className={cn("h-full rounded-full forced-colors:bg-[Highlight]", level === "ok" ? "bg-cms-accent" : level === "near" ? "bg-cms-draft" : "bg-cms-danger")}
          style={{ width: `${percent}%`, minWidth: percent > 0 ? 4 : 0 }}
        />
      </div>
      <p className="m-0 text-cms-subtle">{help}</p>
      {advice ? (
        <p className="m-0 flex items-start gap-1.5 text-cms-text">
          <WarningIcon aria-hidden="true" className={cn("mt-px shrink-0", level === "full" ? "text-cms-danger" : "text-cms-draft")} size={14} />
          {advice}
        </p>
      ) : null}
    </div>
  );
}
