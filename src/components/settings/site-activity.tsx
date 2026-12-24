import { useState } from "react";
import { cn } from "../../lib/class-names";
import { formatDateTime } from "../../lib/format";
import { columnHeaderClass, ScrollArea, StatusBadge } from "../atoms";
import { SiteList, SiteListTools } from "./site-list";

const events = new Map([
  ["form.submitted", "Form submitted"],
  ["account.created", "Account created"],
  ["order.paid", "Order paid"],
  ["subscription.active", "Subscription active"],
  ["subscription.revoked", "Subscription ended"]
]);
const statuses = {
  failed: { label: "Failed", tone: "danger" },
  pending: { label: "Pending", tone: "pending" },
  delivered: { label: "Delivered", tone: "success" },
  received: { label: "Received", tone: "success" }
} as const;
const filters = [{ value: "all", label: "All statuses" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label }))];

type Entry = {
  id: string;
  event: string;
  label?: string | null;
  direction: "in" | "out";
  status: keyof typeof statuses;
  attempts: number;
  createdAt: string;
};
type Activity = { configured: boolean; events: Entry[] };
const eventName = (entry: Entry) => events.get(entry.event) ?? "Website update";
const direction = (entry: Entry) => entry.direction === "in" ? "Incoming" : "Outgoing";
const row = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 @lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_5rem_6.5rem]";

/** Read-only, even when a delivery failed. The agency handles recovery. */
export function SiteActivity() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const search = query.trim().toLowerCase();
  return (
    <SiteList<Activity> name="Website activity" path="/cms/activity">
      {({ events }, reload, _denied, loading) => {
        const matches = events.filter(entry =>
          (status === "all" || status === entry.status) &&
          [eventName(entry), entry.label ?? "", direction(entry)].some(value => value.toLowerCase().includes(search))
        );
        return (
          <>
            <SiteListTools
              count={matches.length === 1 ? "1 event" : `${matches.length} events`}
              label="Search recent activity" loading={loading} options={filters} query={query} reload={reload} status={status}
              onQuery={setQuery} onStatus={setStatus}
            />
            <ScrollArea className="min-h-0 flex-1">
              {matches.length === 0 ? (
                <p className="m-0 p-6 text-center text-ui text-cms-muted">
                  {events.length ? "No events match this search or filter." : "Incoming and outgoing updates will appear here."}
                </p>
              ) : (
                <div aria-label="Recent activity" className="@container" role="table">
                  <div className={cn(columnHeaderClass, row, "@max-lg:sr-only")} role="row">
                    <span role="columnheader">Event</span>
                    <span role="columnheader">Date</span>
                    <span role="columnheader">Attempts</span>
                    <span role="columnheader">Status</span>
                  </div>
                  {matches.map(entry => (
                    <div className={cn(row, "min-h-10 border-b border-cms-line py-2 text-ui text-cms-muted")} key={entry.id} role="row">
                      <div className="min-w-0 wrap-anywhere" role="cell">
                        <p className="m-0 font-medium text-cms-text">{eventName(entry)}</p>
                        <p className="m-0">{direction(entry)}{entry.label ? ` · ${entry.label}` : ""}</p>
                      </div>
                      <span className="tabular-nums @max-lg:row-start-2" role="cell"><time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time></span>
                      <span className="tabular-nums @max-lg:col-start-2 @max-lg:row-start-2 @max-lg:justify-self-end" role="cell">
                        <span aria-hidden="true" className="@lg:hidden">Attempts · </span>
                        {entry.direction === "out" ? entry.attempts : "—"}
                      </span>
                      <span className="@max-lg:justify-self-end" role="cell"><StatusBadge {...statuses[entry.status]} /></span>
                    </div>
                  ))}
                </div>
              )}
              {events.length >= 100 ? <p className="m-0 p-3 text-ui text-cms-muted">Showing the latest 100 events.</p> : null}
            </ScrollArea>
          </>
        );
      }}
    </SiteList>
  );
}
