import assert from "node:assert/strict";
import { test } from "node:test";
import { createRestCmsBackend } from "../src/cms/rest-backend.ts";
import { publishTargets } from "../src/cms/publish-targets.ts";
import { mockCmsBackend } from "../src/cms/mock-adapter.ts";
import type { JournalRebuildFailure, PublishTarget, SitePublishing } from "../src/cms/types.ts";

const destinations = { staging: "https://shop-stage.vercel.app", production: "https://shop.example.com" };
const reviewed = [{ collectionId: "articles", id: "a-1", modifiedAt: "2026-12-12T06:15:02Z" }];

function fixture(options: {
  journalRebuildFailures?: JournalRebuildFailure[];
  fail?: PublishTarget;
  direct?: boolean;
  unavailable?: boolean;
  current?: SitePublishing["destinations"] | null;
  blocked?: boolean;
} = {}) {
  const calls: string[] = [];
  const backend = createRestCmsBackend({
    async apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
      const url = new URL(path, "https://example.test");
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (path === "/cms/publishing") {
        return { destinations: options.current === null ? undefined : options.current ?? destinations } as T;
      }
      if (path === "/cms/publish") {
        calls.push("publish " + body.target);
        assert.deepEqual(body.reviewed, reviewed);
        return { published: 1, revision: body.target + "-snapshot", journalRebuildFailures: options.journalRebuildFailures } as T;
      }
      if (path === "/deploy") {
        calls.push("deploy " + body.target);
        assert.ok(!body.revision || body.revision === body.target + "-snapshot");
        return { triggered: true, jobId: options.direct ? "dpl_" + body.target : undefined, triggeredAt: "2026-12-12T06:16:00Z", baselineDeploymentId: "base", revision: body.target + "-build" } as T;
      }
      assert.equal(url.pathname, "/deploy-status");
      const target = url.searchParams.get("target");
      const id = url.searchParams.get("id");
      calls.push((id ? "status " : "after ") + target);
      assert.equal(url.searchParams.get("revision"), target + "-build");
      if (options.unavailable) throw Error("Offline");
      if (!id) {
        assert.equal(url.searchParams.get("after"), "base");
        return { state: "BUILDING", id: "dpl_" + target } as T;
      }
      assert.equal(id, "dpl_" + target);
      return { state: options.fail === target ? "ERROR" : "READY", id } as T;
    }
  });
  const run = (targets: PublishTarget[], rebuild = false) => publishTargets({
    backend, targets, reviewed: rebuild ? undefined : reviewed, destinations,
    onProgress: () => {},
    beforePublish: async () => { calls.push("save"); return !options.blocked; },
    onPublished: () => calls.push("promoted"),
    onJournalRebuildFailure: (sites) => calls.push("check " + sites.map(({ name }) => name).join(", ")),
    wait: async () => {}
  });
  return { calls, run };
}

test("both destinations require a confirmed staging build and separate production review", async () => {
  const { calls, run } = fixture();
  assert.deepEqual(await run(["production", "staging"]), { ok: true, completed: ["staging", "production"] });
  assert.deepEqual(calls, [
    "save", "publish staging", "deploy staging", "after staging", "status staging",
    "publish production", "promoted", "deploy production", "after production", "status production"
  ]);
});

test("reader rebuild failure names the site and leaves the source deployment independent", async () => {
  const { calls, run } = fixture({ journalRebuildFailures: [{ name: "Regional news", slug: "regional" }] });
  assert.equal((await run(["production"])).ok, true);
  assert.ok(calls.includes("check Regional news"));
  assert.equal(calls.filter((call) => call === "deploy production").length, 1);
});

test("production only and targeted retries never start a second deployment", async () => {
  const { calls, run } = fixture();
  assert.equal((await run(["production"])).ok, true);
  assert.deepEqual(calls, ["save", "publish production", "promoted", "deploy production", "after production", "status production"]);
  calls.length = 0;
  assert.equal((await run(["staging"], true)).ok, true);
  assert.deepEqual(calls, ["deploy staging", "after staging", "status staging"]);
});

test("a staging failure or an uncertain result never publishes to production", async () => {
  for (const unavailable of [false, true]) {
    const { calls, run } = fixture({ fail: "staging", unavailable });
    const result = await run(["staging", "production"]);
    assert(!result.ok);
    assert.deepEqual(result.completed, []);
    assert.equal(result.target, "staging");
    assert.equal(result.retry, unavailable ? null : "deployment");
    assert.ok(!calls.includes("promoted") && !calls.some((call) => call.includes("production")));
  }
});

test("a failed production deploy reports partial success and retries the build only", async () => {
  const { run } = fixture({ fail: "production" });
  const result = await run(["staging", "production"]);
  assert(!result.ok);
  assert.deepEqual(result.completed, ["staging"]);
  assert.equal(result.target, "production");
  assert.equal(result.retry, "deployment");
});

test("missing support, a disconnected destination and a changed host each block the entire run", async () => {
  for (const current of [null, { ...destinations, production: null }, { ...destinations, staging: "https://other.vercel.app" }]) {
    const { calls, run } = fixture({ current });
    assert.equal((await run(["staging", "production"])).ok, false);
    assert.deepEqual(calls, []);
  }
  const { calls, run } = fixture({ blocked: true });
  assert.equal((await run(["production"])).ok, false);
  assert.deepEqual(calls, ["save"]);
});

test("staging in the mock preserves the live snapshot and reviewed queue", async (t) => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: globalThis.setTimeout } });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));
  const { data } = mockCmsBackend;
  const { records } = await data.listRecords("articles");
  const queued = records.filter((row) => row.publishStatus === "queued_to_publish");
  assert.ok(queued.length);
  const versions = queued.map(({ id, modifiedAt }) => ({ collectionId: "articles", id, modifiedAt }));
  await assert.rejects(data.publishQueued("articles", [], "staging"), /queue changed/i);
  assert.equal((await data.publishQueued("articles", versions, "staging")).published, queued.length);
  assert.deepEqual((await data.listRecords("articles")).records, records);
  assert.equal((await data.publishQueued("articles", versions, "production")).published, queued.length);
  assert.equal((await data.getRecord("articles", queued[0].id)).publishStatus, "published");
});

test("managed publishing follows the exact returned deployment even during another push", async () => {
  const { calls, run } = fixture({ direct: true });
  assert.equal((await run(["staging"])).ok, true);
  assert.deepEqual(calls, ["save", "publish staging", "deploy staging", "status staging"]);
});
