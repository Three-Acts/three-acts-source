import type { ApiFetch } from "@three-acts/sdk/auth";
import type { PublishTarget, ReviewedRecord } from "./types";
import { fromDateTimeLocal, toDateTimeLocal } from "../lib/format";

export type ScheduleRequest = {
  target: PublishTarget;
  scheduledAt: string;
  version: string;
  reviewed: ReviewedRecord[];
};

export type PublishSchedule = Omit<ScheduleRequest, "version"> & {
  id: string;
  title: string;
  itemCount: number;
  createdAt: string;
  status: "scheduled" | "running" | "deploying" | "published" | "failed" | "cancelled";
  message?: string;
};

/** Captured at review time. A subsequent draft must not rename a scheduled version. */
export type ScheduleItem = ReviewedRecord & { title: string; collectionLabel: string };

export type ScheduleClient = {
  list: (signal?: AbortSignal) => Promise<PublishSchedule[]>;
  items: (id: string, signal?: AbortSignal) => Promise<ScheduleItem[]>;
  create: (request: ScheduleRequest) => Promise<PublishSchedule[]>;
  cancel: (id: string) => Promise<PublishSchedule[]>;
};

/** apiFetch supplies the signed-in editor and immutable workspace/site scope. */
export function restSchedules(apiFetch: ApiFetch): ScheduleClient {
  async function send(body?: ScheduleRequest | { cancel: string }, signal?: AbortSignal) {
    const { schedules } = await apiFetch<{ schedules: PublishSchedule[] }>("/cms/schedules", body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store", signal });
    return schedules;
  }
  return {
    list: signal => send(undefined, signal),
    async items(id, signal) {
      const { items } = await apiFetch<{ items: ScheduleItem[] }>(`/cms/schedules?id=${encodeURIComponent(id)}`, {
        cache: "no-store", signal
      });
      return items;
    },
    create: request => send(request),
    cancel: id => send({ cancel: id })
  };
}

/** Reject a local time in a daylight-saving gap instead of silently rolling it forward. */
export function scheduleInstant(local: string, now: number) {
  const instant = fromDateTimeLocal(local);
  if (!instant || toDateTimeLocal(instant) !== local) return { error: "Choose a valid local date and time." };
  if (Date.parse(instant) <= now) return { error: "Choose a time in the future." };
  return { instant };
}
