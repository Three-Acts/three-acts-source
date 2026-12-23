import assert from "node:assert/strict";
import { test } from "node:test";
import { assetFileProblem } from "../src/components/assets/asset-files.ts";
import { onLibraryUpload, trackLibraryUpload } from "../src/components/assets/library-uploads.ts";

function fakeWindow() {
  const listening = new Set<unknown>();
  return {
    listening,
    addEventListener: (_type: string, listener: unknown) => { listening.add(listener); },
    removeEventListener: (_type: string, listener: unknown) => { listening.delete(listener); }
  };
}

test("closing the tab is guarded for as long as any upload runs", async () => {
  const target = fakeWindow();
  const gates: Array<{ done: (value: string) => void; fail: (error: Error) => void }> = [];
  const start = () => trackLibraryUpload({}, () => new Promise<string>((done, fail) => gates.push({ done, fail })), target);
  const first = start();
  const second = start();
  assert.equal(target.listening.size, 1);
  gates[0].done("a");
  await first;
  assert.equal(target.listening.size, 1, "one is still on its way");
  gates[1].fail(new Error("offline"));
  await assert.rejects(second);
  assert.equal(target.listening.size, 0);
});

test("a file reaches the view that is open when it lands, on the same site only", async () => {
  const site = {};
  const seen: string[] = [];
  const stopFirst = onLibraryUpload<string>(site, (record) => seen.push(`first:${record}`));
  let land!: (value: string) => void;
  const upload = trackLibraryUpload(site, () => new Promise<string>((resolve) => { land = resolve; }), fakeWindow());
  stopFirst();
  const stop = onLibraryUpload<string>(site, (record) => seen.push(`second:${record}`));
  const stopOther = onLibraryUpload<string>({}, (record) => seen.push(`other:${record}`));
  land("photo");
  await upload;
  assert.deepEqual(seen, ["second:photo"]);
  stop();
  stopOther();
});

test("empty and too-large files are refused before anything is sent", () => {
  assert.equal(assetFileProblem({ name: "a.png", size: 0 }), "a.png is empty. Choose another file.");
  assert.equal(assetFileProblem({ name: "a.mp4", size: 101 * 1024 * 1024 }), "a.mp4 is larger than 100 MiB. Choose a smaller file.");
  assert.equal(assetFileProblem({ name: "a.png", size: 1 }), undefined);
});
