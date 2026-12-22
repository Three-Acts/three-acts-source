import type { PreviewPage } from "./preview-document";

export function accessLost(error: unknown) {
  if (!error || typeof error !== "object") return false;
  if ("status" in error && (error.status === 401 || error.status === 403)) return true;
  return "code" in error && (error.code === "unauthorized" || error.code === "forbidden");
}

function busy(error: unknown) {
  return error && typeof error === "object" && "code" in error && error.code === "preview_busy" &&
    "status" in error && error.status === 429;
}

const delays = [400, 1000, 2000, 4000];

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/** A renderer in another tab may hold the lock. Only retry explicit contention. */
export async function loadPreview(render: () => Promise<PreviewPage>, signal: AbortSignal): Promise<PreviewPage> {
  for (let attempt = 0; ; attempt++) {
    // StrictMode can dispose the initial session before a render is needed.
    await Promise.resolve();
    signal.throwIfAborted();
    try {
      return await render();
    } catch (error) {
      if (!busy(error) || attempt >= delays.length || signal.aborted) throw error;
      await pause(delays[attempt], signal);
    }
  }
}
