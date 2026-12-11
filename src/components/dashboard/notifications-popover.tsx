import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import type { NotificationView } from "@three-acts/authoring/agency";
import { cn } from "../../lib/class-names";
import type { AgencyClient } from "../../cms/agency-client";
import { workspacePath } from "../../cms/workspace-paths";
import { Avatar, Button, iconButtonVariants, insetFocusRing, PopoverHeader, PopoverPopup, Skeleton, useToast } from "../atoms";
import { DashboardIcon } from "./dashboard-icon";
import { linkClick, type Navigate } from "./navigation";
import { notificationText, relativeTime } from "./notification-text";

type NotificationsPopoverProps = {
  agency: AgencyClient;
  navigate: Navigate;
  onUnreadChange: (count: number) => void;
  unread: number;
};

type Feed = { status: "loading" } | { status: "ready"; items: NotificationView[] } | { status: "error" };

/** The bell: invitations accepted, sites added and published, and access you were given. */
export function NotificationsPopover({ agency, navigate, onUnreadChange, unread }: NotificationsPopoverProps) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<Feed>({ status: "loading" });

  function load() {
    setFeed((current) => current.status === "ready" ? current : { status: "loading" });
    agency.notifications().then(
      (items) => {
        setFeed({ status: "ready", items });
        onUnreadChange(items.filter((item) => item.unread).length);
      },
      () => setFeed({ status: "error" })
    );
  }

  async function markAllRead() {
    try {
      await agency.markNotificationsRead();
      setFeed((current) => current.status === "ready" ? { status: "ready", items: current.items.map((item) => ({ ...item, unread: false })) } : current);
      onUnreadChange(0);
    } catch {
      toast.push({
        tone: "error",
        emphasis: "tinted",
        title: "Notifications couldn’t be marked as read",
        description: "Check your connection and try again.",
        actions: [{ label: "Try again", onClick: () => void markAllRead() }]
      });
    }
  }

  const items = feed.status === "ready" ? feed.items : [];
  const anyUnread = items.some((item) => item.unread) || (feed.status !== "ready" && unread > 0);

  return (
    <Popover.Root
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
      open={open}
    >
      <span className="relative">
        <Popover.Trigger aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className={cn(iconButtonVariants({ tone: "bare", size: "sm" }), "data-popup-open:bg-cms-raised data-popup-open:text-cms-text")}>
          <DashboardIcon name="bell" />
        </Popover.Trigger>
        {unread ? <span aria-hidden="true" className="pointer-events-none absolute left-4.25 top-1 size-2 rounded-full border border-cms-bg bg-cms-accent forced-colors:bg-[Highlight]" /> : null}
      </span>
      {/* Hangs 4px below the header, its right edge in line with the account avatar beside the bell (6px gap + 28px). */}
      <PopoverPopup alignOffset={-34} className="w-85 max-w-viewport" sideOffset={10}>
        <PopoverHeader end={<Button disabled={!anyUnread} onClick={() => void markAllRead()} variant="ghost">Mark all as read</Button>} title="Notifications" />
        {feed.status === "loading" ? (
          <div aria-busy="true" aria-label="Loading notifications" className="flex flex-col gap-1 p-1">
            {[0, 1, 2].map((row) => (
              <div className="flex items-start gap-2.5 px-3 py-2.5" key={row}>
                <Skeleton className="size-7 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5 pt-1">
                  <Skeleton className="h-3 w-48" />
                  <Skeleton className="h-2.5 w-16" />
                </div>
              </div>
            ))}
          </div>
        ) : feed.status === "error" ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <p className="m-0 text-ui font-semibold">Notifications couldn’t load</p>
            <p className="m-0 text-ui text-cms-muted">Check your connection and try again.</p>
            <Button className="mt-1" onClick={load}>Try again</Button>
          </div>
        ) : items.length ? (
          <ul className="m-0 flex max-h-[min(28rem,70vh)] list-none flex-col gap-1 overflow-y-auto p-1">
            {items.map((item) => {
              const href = workspacePath(item.workspace.slug);
              return (
                <li key={item.id}>
                  <a
                    className={cn(
                      "flex items-center gap-2.5 rounded-cms px-3 py-2.5 text-cms-text transition-colors hover:bg-cms-elevated",
                      item.unread ? "bg-cms-raised" : "",
                      insetFocusRing
                    )}
                    href={href}
                    onClick={(event) => {
                      setOpen(false);
                      linkClick(href, navigate)(event);
                    }}
                  >
                    <Avatar name={item.actor.name} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-ui" title={notificationText(item)}>{notificationText(item)}</span>
                        {item.unread ? <span className="size-1.5 shrink-0 rounded-full bg-cms-accent forced-colors:bg-[Highlight]"><span className="sr-only">Unread</span></span> : null}
                      </span>
                      <time className="text-micro text-cms-subtle" dateTime={item.at}>{relativeTime(item.at)}</time>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <span className="grid size-9 place-items-center rounded-full bg-cms-raised text-cms-muted"><DashboardIcon name="bell-18" /></span>
            <p className="m-0 text-ui font-semibold">You’re all caught up</p>
            <p className="m-0 text-ui text-cms-muted">Invitations, new sites and publishing updates show up here.</p>
          </div>
        )}
      </PopoverPopup>
    </Popover.Root>
  );
}
