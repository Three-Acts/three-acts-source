import { describeCmsError } from "./errors";
import { publishTargets } from "./publish-targets";
import type { PublishSchedule, ScheduleClient, ScheduleItem, ScheduleRequest } from "./publish-schedules";
import type { CmsBackend, PublishTarget, ReviewedRecord } from "./types";
import { getRecordTitle } from "../lib/records";

type Job = {
  schedule: PublishSchedule;
  items: ScheduleItem[];
  timer?: ReturnType<typeof setTimeout>;
};

// Like the mock CMS, jobs live for the lifetime of this tab, independently of the popup.
const jobsBySite = new Map<string, Job[]>();

/** Reviews a schedule is publishing now, so the version they make says so. */
const scheduledReviews = new WeakSet<ReviewedRecord[]>();
export const isScheduledPublish = (reviewed?: ReviewedRecord[]) => Boolean(reviewed && scheduledReviews.has(reviewed));

/** The demo's sites share a single record store. Reserve only exact versions. */
export function assertNotScheduled(reviewed: ReviewedRecord[], target: PublishTarget) {
  const key = ({ collectionId, id, modifiedAt }: ReviewedRecord) => JSON.stringify([collectionId, id, modifiedAt]);
  const versions = new Set(reviewed.map(key));
  for (const jobs of jobsBySite.values()) {
    const match = jobs.some(job => job.schedule.status === "scheduled" && job.schedule.target === target &&
      job.items.some(item => versions.has(key(item))));
    if (match) throw new Error("Some items are scheduled. Deselect them or cancel their schedule first.");
  }
}

async function checkReview(backend: CmsBackend, { target, version, reviewed }: ScheduleRequest) {
  const setup = await backend.publishing?.get();
  if (!setup?.destinations?.[target] || !version || version !== setup.environments?.[target]?.version) {
    throw new Error("The destination changed. Review the publishing settings again.");
  }
  if (!reviewed.length || reviewed.length > 3000) throw new Error("Select between 1 and 3,000 items.");
  const collections = new Map((await backend.data.listCollections()).map(collection => [collection.id, collection]));
  const ids = [...new Set(reviewed.map(item => item.collectionId))];
  const groups = new Map(await Promise.all(ids.map(async id => {
    const { records } = await backend.data.listRecords(id);
    return [id, new Map(records.map(record => [record.id, record]))] as const;
  })));
  const seen = new Set<string>();
  return reviewed.map(item => {
    const collection = collections.get(item.collectionId);
    const record = groups.get(item.collectionId)?.get(item.id);
    if (!collection || !record || record.modifiedAt !== item.modifiedAt || !["draft", "queued_to_publish"].includes(record.publishStatus)) {
      throw new Error("An item changed. Review the saved items again before scheduling.");
    }
    const key = JSON.stringify([item.collectionId, item.id]);
    if (seen.has(key)) throw new Error("Only select each item once.");
    seen.add(key);
    return { ...item, title: getRecordTitle(collection, record), collectionLabel: collection.label };
  });
}

export function mockSchedules(backend: CmsBackend, site: string, onPublished?: () => void): ScheduleClient {
  const list = () => (jobsBySite.get(site) ?? []).map(({ schedule }) => structuredClone(schedule));

  async function run(job: Job, version: string) {
    const { schedule, items } = job;
    const { target } = schedule;
    if (schedule.status !== "scheduled") return;
    const remaining = Date.parse(schedule.scheduledAt) - Date.now();
    if (remaining > 0) {
      job.timer = setTimeout(() => void run(job, version), Math.min(remaining, 2_147_483_647));
      return;
    }
    schedule.status = "running";
    try {
      const setup = await backend.publishing?.get();
      if (!setup?.destinations?.[target] || setup.environments?.[target]?.version !== version) {
        throw new Error("The publishing destination changed after scheduling.");
      }
      const reviewed = items.map(({ collectionId, id, modifiedAt }) => ({ collectionId, id, modifiedAt }));
      await checkReview(backend, { target, version, reviewed, scheduledAt: schedule.scheduledAt }).catch(() => {
        throw new Error("An item was edited after scheduling. Review it and schedule again.");
      });
      scheduledReviews.add(reviewed);
      const result = await publishTargets({
        backend, targets: [target], scope: "selected", reviewed,
        destinations: setup.destinations, environments: setup.environments,
        onPublished, onProgress: (_, phase) => { if (phase === "building") schedule.status = "deploying"; }
      });
      if (!result.ok) throw new Error(result.reason);
      schedule.status = "published";
    } catch (error) {
      schedule.status = "failed";
      schedule.message = describeCmsError(error);
    }
  }

  return {
    list: async () => list(),
    async items(id) {
      const job = jobsBySite.get(site)?.find(item => item.schedule.id === id);
      if (!job) throw new Error("Schedule not found.");
      return structuredClone(job.items);
    },
    async create(request) {
      const { target, version, scheduledAt } = request;
      const reviewed = request.reviewed.map(item => ({ ...item }));
      const items = await checkReview(backend, { ...request, reviewed });
      if (!(Date.parse(scheduledAt) > Date.now())) throw new Error("Choose a time in the future.");
      assertNotScheduled(reviewed, target);
      const schedule: PublishSchedule = {
        id: crypto.randomUUID(), target, status: "scheduled", createdAt: new Date().toISOString(),
        title: items[0].title, itemCount: reviewed.length, scheduledAt, reviewed: [reviewed[0]]
      };
      const job = { schedule, items };
      jobsBySite.set(site, [job, ...(jobsBySite.get(site) ?? [])]);
      void run(job, version);
      return list();
    },
    async cancel(id) {
      const job = jobsBySite.get(site)?.find(item => item.schedule.id === id);
      if (job?.schedule.status !== "scheduled") throw new Error("That job can no longer be cancelled. Refresh the schedules list.");
      clearTimeout(job.timer);
      job.schedule.status = "cancelled";
      return list();
    }
  };
}
