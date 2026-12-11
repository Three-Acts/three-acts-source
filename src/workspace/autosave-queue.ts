/**
 * The record session's save scheduler, kept free of React and of records so
 * it can be unit-tested with fake timers (tests/autosave-queue.test.ts).
 *
 * Guarantees:
 * - **Serialised.** Saves, flushes and exclusive tasks (status changes,
 *   revert) run one at a time, so a record never has two PUTs in flight.
 * - **Coalescing.** `save()` reads the latest draft when it runs, so a burst
 *   of edits becomes one save; edits made while a save is in flight are
 *   picked up by the next one (the caller merges the response with
 *   `mergeRecordResponse` so they are never overwritten).
 * - **Debounced.** With `auto`, an edit (re)starts a `debounceMs` timer.
 * - **Conflict pauses.** A `conflict` outcome stops all saving until
 *   `resume()` (after the user reloads).
 * - **Failure backs off.** A `failed` outcome keeps the record dirty and
 *   retries after an increasing delay; edits meanwhile do not hammer the
 *   server. `retry()` tries immediately. An `invalid` outcome (the server
 *   rejected the values) waits for the next edit or an explicit retry.
 * - **Flush.** `flush()` saves now and resolves once nothing unsaved is left
 *   (true) or saving failed / is paused (false), for navigation, status
 *   actions and unmount.
 */
export type SaveOutcome = "saved" | "conflict" | "failed" | "invalid";

export type AutosavePhase = "idle" | "scheduled" | "saving" | "failed" | "paused";

export type AutosaveSnapshot = {
  phase: AutosavePhase;
  /** Consecutive failed attempts; resets on success. */
  failures: number;
  /** Delay before the automatic retry after a failure, or null when none is scheduled. */
  retryInMs: number | null;
};

export const idleAutosave: AutosaveSnapshot = { phase: "idle", failures: 0, retryInMs: null };

export type Timers = {
  set: (callback: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

export type AutosaveQueueOptions = {
  /** Persists the latest draft (read at call time) and reports the outcome. */
  save: () => Promise<SaveOutcome>;
  /** Whether anything is left to save right now. */
  isDirty: () => boolean;
  /** Save on its own after edits. False = explicit save only (flush/retry/run). */
  auto?: boolean;
  debounceMs?: number;
  /** Delays for successive automatic retries after `failed`; the last repeats. */
  backoffMs?: readonly number[];
  timers?: Timers;
  onChange?: (snapshot: AutosaveSnapshot) => void;
};

export type AutosaveQueue = {
  /** Notes an edit: (re)starts the debounce unless paused or backing off. */
  edit: () => void;
  /** Saves now (skipping the debounce) until clean; false if saving failed or is paused. */
  flush: () => Promise<boolean>;
  /** The user's Retry after a failure: same as flush, ignoring the backoff timer. */
  retry: () => Promise<boolean>;
  /** Runs an exclusive save-like task (status change, revert) after any in-flight save. */
  run: (task: () => Promise<SaveOutcome>) => Promise<SaveOutcome>;
  /** Stops all saving (a conflict detected elsewhere). */
  pause: () => void;
  /** Re-enables saving after the user reloaded; reschedules if still dirty. */
  resume: () => void;
  /** Stops timers; any in-flight save still settles. */
  dispose: () => void;
  snapshot: () => AutosaveSnapshot;
};

const defaultTimers: Timers = {
  set: (callback, ms) => globalThis.setTimeout(callback, ms),
  clear: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>)
};

type PumpResult = "clean" | "dirty" | "failed" | "paused";

export function createAutosaveQueue({
  save,
  isDirty,
  auto = true,
  debounceMs = 1000,
  backoffMs = [2000, 5000, 15000, 30000],
  timers = defaultTimers,
  onChange
}: AutosaveQueueOptions): AutosaveQueue {
  let snapshot = idleAutosave;
  let timer: unknown = null;
  let timerKind: "debounce" | "retry" | null = null;
  let wantSave = false;
  let paused = false;
  let disposed = false;
  let failures = 0;
  let failedState: "failed" | "invalid" | null = null;
  let pump: Promise<PumpResult> | null = null;
  let busy = 0;
  let tail: Promise<unknown> = Promise.resolve();

  function emit(patch: Partial<AutosaveSnapshot>) {
    const next = { ...snapshot, ...patch };
    if (next.phase === snapshot.phase && next.failures === snapshot.failures && next.retryInMs === snapshot.retryInMs) return;
    snapshot = next;
    onChange?.(snapshot);
  }

  function clearTimer() {
    if (timer !== null) timers.clear(timer);
    timer = null;
    timerKind = null;
  }

  function startTimer(kind: "debounce" | "retry", ms: number) {
    clearTimer();
    timerKind = kind;
    timer = timers.set(() => {
      timer = null;
      timerKind = null;
      void requestPump();
    }, ms);
  }

  /** The phase once nothing is running. */
  function settle() {
    if (busy > 0) return;
    if (paused) emit({ phase: "paused", retryInMs: null });
    else if (failedState) emit({ phase: "failed" });
    else emit({ phase: timerKind === "debounce" ? "scheduled" : "idle", retryInMs: null });
  }

  function serial<T>(job: () => Promise<T>): Promise<T> {
    const result = tail.then(job, job);
    tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  function recordFailure(outcome: "failed" | "invalid") {
    failures += 1;
    failedState = outcome;
    if (outcome === "failed" && auto && !disposed) {
      const delay = backoffMs[Math.min(failures - 1, backoffMs.length - 1)] ?? debounceMs;
      startTimer("retry", delay);
      emit({ phase: "failed", failures, retryInMs: delay });
    } else {
      emit({ phase: "failed", failures, retryInMs: null });
    }
  }

  function recordSuccess() {
    failures = 0;
    failedState = null;
    emit({ failures: 0, retryInMs: null });
  }

  /** Nothing left to save (e.g. the edit that failed was undone): the failure is no longer true. */
  function clearFailureIfClean() {
    if (!failedState || isDirty()) return;
    if (timerKind === "retry") clearTimer();
    recordSuccess();
    settle();
  }

  function requestPump(): Promise<PumpResult> {
    if (paused) return Promise.resolve("paused");
    wantSave = true;
    if (pump) return pump;

    const current = serial(async (): Promise<PumpResult> => {
      busy += 1;
      try {
        while (wantSave && !paused && !disposed) {
          wantSave = false;
          if (!isDirty()) {
            clearFailureIfClean();
            break;
          }
          emit({ phase: "saving" });
          let outcome: SaveOutcome;
          try {
            outcome = await save();
          } catch {
            outcome = "failed";
          }
          if (outcome === "saved") {
            recordSuccess();
            continue;
          }
          if (outcome === "conflict") {
            paused = true;
            clearTimer();
            return "paused";
          }
          recordFailure(outcome);
          return "failed";
        }
        if (paused) return "paused";
        return isDirty() ? "dirty" : "clean";
      } finally {
        busy -= 1;
        if (pump === current) pump = null;
        settle();
      }
    });

    pump = current;
    return current;
  }

  async function flush(): Promise<boolean> {
    for (;;) {
      if (paused) return false;
      if (disposed) return !isDirty();
      if (!isDirty() && !pump && busy === 0) {
        // Nothing to save: a pending debounce or an old failure is moot.
        clearTimer();
        clearFailureIfClean();
        settle();
        return true;
      }
      clearTimer();
      const result = await requestPump();
      if (result === "clean") return true;
      if (result === "failed" || result === "paused") return false;
      // "dirty": an edit landed during the last save; save that too.
    }
  }

  return {
    edit() {
      if (disposed || paused || !auto) return;
      // Backing off after a network failure: the retry timer stands.
      if (failedState === "failed" && timerKind === "retry") return;
      startTimer("debounce", debounceMs);
      if (busy === 0 && !failedState) emit({ phase: "scheduled" });
    },
    flush,
    retry() {
      if (timerKind === "retry") clearTimer();
      return flush();
    },
    run(task) {
      if (paused) return Promise.resolve<SaveOutcome>("conflict");
      if (timerKind === "debounce") clearTimer();
      return serial(async () => {
        busy += 1;
        emit({ phase: "saving" });
        let outcome: SaveOutcome;
        try {
          outcome = await task();
        } catch {
          outcome = "failed";
        }
        busy -= 1;
        if (outcome === "conflict") {
          paused = true;
          clearTimer();
        } else if (outcome === "saved") {
          recordSuccess();
          if (auto && !disposed && isDirty()) startTimer("debounce", debounceMs);
        }
        // A failed status action is reported by the caller; it does not
        // put plain autosave into backoff.
        settle();
        return outcome;
      });
    },
    pause() {
      paused = true;
      clearTimer();
      settle();
    },
    resume() {
      if (!paused) return;
      paused = false;
      failures = 0;
      failedState = null;
      emit({ failures: 0, retryInMs: null });
      if (auto && !disposed && isDirty()) startTimer("debounce", debounceMs);
      settle();
    },
    dispose() {
      disposed = true;
      clearTimer();
    },
    snapshot: () => snapshot
  };
}
