import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { assertNotScheduled, mockSchedules } from "../src/cms/mock-schedules.ts";
import { restSchedules, scheduleInstant, type ScheduleRequest } from "../src/cms/publish-schedules.ts";
import { createRestCmsBackend } from "../src/cms/rest-backend.ts";

const reviewed = [{ collectionId: "articles", id: "one", modifiedAt: "2026-12-14T12:00:00.000Z" }];
const now = Date.parse("2026-12-18T07:00:00.000Z");
const request: ScheduleRequest = {
  target: "production", version: "release", scheduledAt: new Date(now + 60000).toISOString(), reviewed
};

test("schedule calls use the scoped API transport and submit only the review, environment and UTC date", async () => {
  const calls: unknown[] = [];
  const client = restSchedules(async <T>(path: string, init?: RequestInit) => {
    calls.push([path, init?.method ?? "GET", init?.body && JSON.parse(String(init.body))]);
    return { schedules: [{ id: "job" }], items: reviewed } as T;
  });
  assert.deepEqual(await client.list(), [{ id: "job" }]);
  await client.create(request);
  assert.deepEqual(await client.items("a/b"), reviewed);
  await client.cancel("job");
  assert.deepEqual(calls, [
    ["/cms/schedules", "GET", undefined],
    ["/cms/schedules", "POST", request],
    ["/cms/schedules?id=a%2Fb", "GET", undefined],
    ["/cms/schedules", "POST", { cancel: "job" }]
  ]);
});

test("local scheduling respects daylight saving and rejects empty, skipped and elapsed times", () => {
  const previous = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.ok(scheduleInstant("", now).error);
    assert.ok(scheduleInstant("2026-12-18T02:00", now).error);
    assert.ok(scheduleInstant("2027-03-14T02:15", now).error);
    assert.equal(scheduleInstant("2027-03-14T03:15", now).instant, "2027-03-14T07:15:00.000Z");
    assert.equal(scheduleInstant("2026-12-18T02:01", now).instant, request.scheduledAt);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

function fixture() {
  const events: unknown[] = [];
  const setup = { version: "release", stale: false, ready: true, title: "First article", edited: false };
  const backend = createRestCmsBackend({
    async apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
      if (path === "/cms/publishing") return {
        destinations: { production: "https://example.com" }, environments: { production: { version: setup.version } }
      } as T;
      if (path === "/cms/collections") return [{ id: "articles", titleField: "title", label: "Articles" }] as T;
      if (path.startsWith("/cms/collections/articles/records")) return {
        records: [reviewed[0], { ...reviewed[0], id: "two" }].map(item => ({
          ...item, ...(setup.edited && { modifiedAt: "2026-12-18T07:00:30.000Z" }), values: { title: item.id === "two" ? "Next article" : setup.title }, publishStatus: "draft"
        }))
      } as T;
      if (path === "/cms/publish") {
        events.push(JSON.parse(String(init?.body)));
        if (setup.stale) throw Error("Version changed");
        return { published: 1, revision: "snapshot" } as T;
      }
      if (path === "/deploy") {
        events.push("deploy");
        return { triggered: true, deploymentId: "dpl_1", revision: "build" } as T;
      }
      assert.match(path, /^\/deploy-status\?/);
      return { state: setup.ready ? "READY" : "ERROR", id: "dpl_1" } as T;
    }
  });
  return { backend, events, setup };
}

test("scheduled versions are protected until cancellation, with site-scoped lists and cancellation", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const { backend, events } = fixture();
  const a = mockSchedules(backend, "one");
  const b = mockSchedules(backend, "two");
  await assert.rejects(a.create({ ...request, scheduledAt: new Date(now).toISOString() }), /future/);
  await assert.rejects(a.create({ ...request, reviewed: [{ ...reviewed[0], modifiedAt: "stale" }] }), /changed/);
  const [pending] = await a.create(request);
  assert.equal(pending.title, "First article");
  assert.equal(pending.itemCount, 1);
  assert.throws(() => assertNotScheduled(reviewed, "production"), /scheduled/);
  assertNotScheduled(reviewed, "staging");
  assertNotScheduled([{ ...reviewed[0], id: "two" }], "production");
  await assert.rejects(a.create(request), /scheduled/);
  assert.deepEqual(await b.list(), []);
  await assert.rejects(b.cancel(pending.id), /no longer/);
  await a.cancel(pending.id);
  assertNotScheduled(reviewed, "production");
  t.mock.timers.tick(60001);
  await setImmediate();
  assert.equal((await a.list())[0].status, "cancelled");
  assert.deepEqual(events, []);
});

test("group schedules expose exactly the reviewed titles and versions to the scheduling site", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const { backend, setup } = fixture();
  const client = mockSchedules(backend, "group");
  const snapshots = [reviewed[0], { ...reviewed[0], id: "two" }];
  const [pending] = await client.create({ ...request, reviewed: snapshots });
  setup.title = "Changed after scheduling";
  assert.equal(pending.itemCount, 2);
  const items = await client.items(pending.id);
  assert.deepEqual(items, [
    { ...snapshots[0], title: "First article", collectionLabel: "Articles" },
    { ...snapshots[1], title: "Next article", collectionLabel: "Articles" }
  ]);
  await assert.rejects(mockSchedules(backend, "other").items(pending.id), /not found/);
  await client.cancel(pending.id);
});

test("mock timers outlive the popup, publish the exact review once and verify deployment", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const { backend, events } = fixture();
  const [pending] = await mockSchedules(backend, "three", () => events.push("promoted")).create(request);
  const reopened = mockSchedules(backend, "three");
  t.mock.timers.tick(59999);
  assert.deepEqual(events, []);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal((await reopened.list())[0].status, "deploying");
  await assert.rejects(reopened.cancel(pending.id), /no longer/);
  t.mock.timers.tick(1200);
  await setImmediate();
  assert.equal((await reopened.list())[0].status, "published");
  assert.deepEqual(events, [
    { scope: "selected", reviewed, target: "production", version: "release" },
    "promoted", "deploy"
  ]);
});

test("schedules fail closed on destination or content changes and report deployment failures", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  for (const failure of ["destination", "content", "deployment"]) {
    const { backend, setup, events } = fixture();
    const client = mockSchedules(backend, failure);
    await client.create({ ...request, scheduledAt: new Date(Date.now() + 60000).toISOString() });
    if (failure === "destination") setup.version = "different";
    if (failure === "content") setup.stale = true;
    if (failure === "deployment") setup.ready = false;
    t.mock.timers.tick(60000);
    await setImmediate();
    t.mock.timers.tick(1200);
    await setImmediate();
    const [job] = await client.list();
    assert.equal(job.status, "failed");
    assert.ok(job.message);
    assert.equal(events.length, failure === "destination" ? 0 : failure === "content" ? 1 : 2);
  }
});

test("a schedule stopped by an edit says an item was edited", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const { backend, setup, events } = fixture();
  const client = mockSchedules(backend, "edited");
  await client.create(request);
  setup.edited = true;
  t.mock.timers.tick(60000);
  await setImmediate();
  const [job] = await client.list();
  assert.equal(job.status, "failed");
  assert.equal(job.message, "An item was edited after scheduling. Review it and schedule again.");
  assert.deepEqual(events, []);
});
