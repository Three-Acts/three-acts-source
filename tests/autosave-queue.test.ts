import assert from "node:assert/strict";
import { test } from "node:test";
import { createAutosaveQueue, type SaveOutcome, type Timers } from "../src/workspace/autosave-queue";

/** Manually advanced timers so debounce/backoff are deterministic. */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const timers: Timers = {
    set(callback, ms) {
      const id = nextId++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clear(handle) {
      pending.delete(handle as number);
    }
  };
  async function advance(ms: number) {
    const target = now + ms;
    for (;;) {
      const due = [...pending.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      pending.delete(due[0]);
      now = due[1].at;
      due[1].callback();
      await settle();
    }
    now = target;
    await settle();
  }
  return { timers, advance, pendingCount: () => pending.size };
}

const settle = async () => {
  for (let index = 0; index < 10; index++) await Promise.resolve();
};

type Deferred = { resolve: (outcome: SaveOutcome) => void; reject: (error: unknown) => void };

/**
 * A record model: `draft` is what the editor holds, `saved` what the server
 * has. A save sends the draft as it is *when the save starts* (coalescing),
 * and calls are held until the test settles them.
 */
function harness(options: { auto?: boolean } = {}) {
  const clock = fakeTimers();
  const model = { draft: 0, saved: 0 };
  const sent: number[] = [];
  const calls: Deferred[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const phases: string[] = [];
  const queue = createAutosaveQueue({
    auto: options.auto,
    debounceMs: 1000,
    backoffMs: [2000, 5000],
    timers: clock.timers,
    isDirty: () => model.draft !== model.saved,
    onChange: (snapshot) => phases.push(snapshot.phase),
    save: () => {
      const value = model.draft;
      sent.push(value);
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      return new Promise<SaveOutcome>((resolve, reject) => {
        calls.push({
          resolve: (outcome) => {
            concurrent -= 1;
            if (outcome === "saved") model.saved = value;
            resolve(outcome);
          },
          reject: (error) => {
            concurrent -= 1;
            reject(error);
          }
        });
      });
    }
  });
  const edit = () => {
    model.draft += 1;
    queue.edit();
  };
  return { clock, model, sent, calls, queue, edit, phases, maxConcurrent: () => maxConcurrent };
}

test("coalesces a burst of edits into one debounced save of the latest draft", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(300);
  h.edit();
  await h.clock.advance(300);
  h.edit();
  await h.clock.advance(999);
  assert.equal(h.sent.length, 0, "no save before the debounce elapses after the last edit");
  assert.equal(h.queue.snapshot().phase, "scheduled");
  await h.clock.advance(1);
  assert.deepEqual(h.sent, [3], "one save carrying the latest draft");
  assert.equal(h.queue.snapshot().phase, "saving");
  h.calls[0].resolve("saved");
  await settle();
  assert.equal(h.queue.snapshot().phase, "idle");
  assert.equal(h.model.saved, 3);
});

test("edits made during an in-flight save are kept and saved next, never concurrently", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  assert.deepEqual(h.sent, [1]);
  // Typing continues while the first PUT is held.
  h.edit();
  h.edit();
  await h.clock.advance(1000);
  assert.equal(h.sent.length, 1, "the debounce firing mid-flight waits for the in-flight save");
  h.calls[0].resolve("saved");
  await settle();
  assert.deepEqual(h.sent, [1, 3], "the follow-up save carries the mid-flight edits");
  assert.equal(h.maxConcurrent(), 1);
  h.calls[1].resolve("saved");
  await settle();
  assert.equal(h.model.saved, 3);
  assert.equal(h.queue.snapshot().phase, "idle");
});

test("a failure keeps the draft dirty, backs off, ignores edits meanwhile, and Retry saves immediately", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  h.calls[0].reject(new Error("offline"));
  await settle();
  assert.equal(h.queue.snapshot().phase, "failed");
  assert.equal(h.queue.snapshot().retryInMs, 2000);
  assert.equal(h.model.saved, 0, "still dirty");
  // Edits while backing off do not trigger more requests.
  h.edit();
  await h.clock.advance(1500);
  assert.equal(h.sent.length, 1, "no hammering during the backoff");
  await h.clock.advance(500);
  assert.equal(h.sent.length, 2, "automatic retry after the backoff");
  h.calls[1].resolve("failed");
  await settle();
  assert.equal(h.queue.snapshot().retryInMs, 5000, "backoff grows");
  // The user presses Retry: immediate attempt, backoff timer dropped.
  const flushed = h.queue.retry();
  await settle();
  assert.equal(h.sent.length, 3);
  assert.equal(h.sent[2], 2, "retry sends the latest draft");
  h.calls[2].resolve("saved");
  assert.equal(await flushed, true);
  assert.equal(h.queue.snapshot().phase, "idle");
  assert.equal(h.queue.snapshot().failures, 0);
  await h.clock.advance(10000);
  assert.equal(h.sent.length, 3, "no stray retry after success");
});

test("an invalid outcome waits for the next edit rather than retrying on a timer", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  h.calls[0].resolve("invalid");
  await settle();
  assert.equal(h.queue.snapshot().phase, "failed");
  await h.clock.advance(60000);
  assert.equal(h.sent.length, 1);
  h.edit();
  await h.clock.advance(1000);
  assert.equal(h.sent.length, 2, "the corrected value is saved after the debounce");
});

test("a conflict pauses autosave until resume, and flush refuses to save over it", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  h.calls[0].resolve("conflict");
  await settle();
  assert.equal(h.queue.snapshot().phase, "paused");
  h.edit();
  await h.clock.advance(5000);
  assert.equal(h.sent.length, 1, "edits after a conflict are not saved");
  assert.equal(await h.queue.flush(), false, "navigation flush reports the unsaved state");
  assert.equal(h.sent.length, 1);
  assert.equal(await h.queue.run(async () => "saved"), "conflict", "status actions are refused while paused");
  // The user reloaded: the server copy becomes the baseline, autosave resumes.
  h.model.saved = h.model.draft - 1;
  h.queue.resume();
  assert.equal(h.queue.snapshot().phase, "scheduled");
  await h.clock.advance(1000);
  assert.equal(h.sent.length, 2);
});

test("flush on navigation saves a pending debounce immediately and waits for in-flight saves", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(400);
  const flushed = h.queue.flush();
  await settle();
  assert.deepEqual(h.sent, [1], "pending debounce is saved now, not dropped");
  let done = false;
  void flushed.then(() => {
    done = true;
  });
  // An edit lands while the flush's save is in flight: the flush saves it too.
  h.edit();
  h.calls[0].resolve("saved");
  await settle();
  assert.equal(done, false, "flush is not done while an edit is unsaved");
  assert.deepEqual(h.sent, [1, 2]);
  h.calls[1].resolve("saved");
  assert.equal(await flushed, true);
  assert.equal(h.clock.pendingCount(), 0, "no leftover debounce timer after a flush");
  assert.equal(h.maxConcurrent(), 1);
});

test("flush reports failure so navigation can guard instead of dropping the edit", async () => {
  const h = harness();
  h.edit();
  const flushed = h.queue.flush();
  await settle();
  h.calls[0].reject(new Error("500"));
  assert.equal(await flushed, false);
  assert.equal(h.model.draft !== h.model.saved, true);
});

test("flush with nothing to save resolves true without a request", async () => {
  const h = harness();
  assert.equal(await h.queue.flush(), true);
  assert.equal(h.sent.length, 0);
});

test("exclusive tasks (status changes) run after the in-flight save, never alongside it", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  let taskStartedWhileSaving = false;
  let taskRan = false;
  const status = h.queue.run(async () => {
    taskStartedWhileSaving = h.calls.length === 1 && h.model.saved === 0;
    taskRan = true;
    return "saved";
  });
  await settle();
  assert.equal(taskRan, false, "waits for the in-flight save");
  h.calls[0].resolve("saved");
  assert.equal(await status, "saved");
  assert.equal(taskStartedWhileSaving, false);
  assert.equal(h.queue.snapshot().phase, "idle");
});

test("explicit-save mode never saves on its own", async () => {
  const h = harness({ auto: false });
  h.edit();
  await h.clock.advance(60000);
  assert.equal(h.sent.length, 0);
  const flushed = h.queue.flush();
  await settle();
  h.calls[0].reject(new Error("offline"));
  assert.equal(await flushed, false);
  await h.clock.advance(60000);
  assert.equal(h.sent.length, 1, "no automatic retry in explicit mode");
});

test("dispose stops scheduled saves", async () => {
  const h = harness();
  h.edit();
  h.queue.dispose();
  await h.clock.advance(5000);
  assert.equal(h.sent.length, 0);
});

test("a refused or failed exclusive task (status change) never schedules a retry", async () => {
  const h = harness();
  assert.equal(await h.queue.run(async () => "invalid"), "invalid");
  assert.equal(await h.queue.run(async () => "failed"), "failed");
  assert.deepEqual(h.queue.snapshot(), { phase: "idle", failures: 0, retryInMs: null }, "the save state is untouched");
  assert.equal(h.clock.pendingCount(), 0, "no retry timer");
  await h.clock.advance(120000);
  assert.equal(h.sent.length, 0, "nothing fires later on its own");
});

test("a failure clears as soon as nothing is left to save (the failing edit was undone)", async () => {
  const h = harness();
  h.edit();
  await h.clock.advance(1000);
  h.calls[0].resolve("invalid");
  await settle();
  assert.equal(h.queue.snapshot().phase, "failed");
  // The editor puts the saved value back: nothing is dirty any more.
  h.model.draft = h.model.saved;
  h.queue.edit();
  await h.clock.advance(1000);
  assert.equal(h.sent.length, 1, "nothing to send");
  assert.deepEqual(h.queue.snapshot(), { phase: "idle", failures: 0, retryInMs: null }, "no stale failure");
  // The same through a flush (navigation) after a network failure with its backoff timer.
  h.model.draft += 1;
  h.queue.edit();
  await h.clock.advance(1000);
  h.calls[1].reject(new Error("offline"));
  await settle();
  assert.equal(h.queue.snapshot().retryInMs, 2000);
  h.model.draft = h.model.saved;
  assert.equal(await h.queue.flush(), true);
  assert.equal(h.queue.snapshot().phase, "idle");
  assert.equal(h.clock.pendingCount(), 0, "the backoff retry is cancelled");
});
