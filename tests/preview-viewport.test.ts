import assert from "node:assert/strict";
import { test } from "node:test";
import { previewNavigation, type PreviewFrame } from "../src/components/site/preview-navigation";
import { OTHER_DEVICES, PREVIEW_DEVICES, previewSize } from "../src/components/site/preview-widths";

const [desktop, tablet, mobile] = PREVIEW_DEVICES;
const area = { width: 1500, height: 800 };

test("each device clamps independently, and a desktop fitted to the edge tracks the canvas", () => {
  for (const [device, min, max] of [[desktop, 1024, 1500], [tablet, 768, 1023], [mobile, 320, 767]] as const) {
    assert.equal(previewSize(device, area, 100).width, min);
    assert.equal(previewSize(device, area, 5000).width, max);
    assert.equal(previewSize(device, area, min + 42).width, min + 42);
  }
  assert.equal(previewSize(desktop, area).width, 1280);
  assert.equal(previewSize(desktop, area, "fit").width, 1500);
  assert.equal(previewSize(desktop, { ...area, width: 1600 }, "fit").width, 1600);
  assert.equal(previewSize(desktop, { ...area, width: 1100 }, 1400).width, 1100);
  const small = previewSize(desktop, { ...area, width: 900 });
  assert.equal(small.width, 1024);
  assert.equal(small.width * small.scale, 900);
});

test("fixed devices rotate in CSS pixels and fit without stretching or clipping", () => {
  for (const device of OTHER_DEVICES) {
    for (const rotated of [true, false]) {
      const { width, height, scale } = previewSize(device, area, undefined, rotated);
      assert.equal(width, rotated ? device.height : device.width);
      assert.equal(height, rotated ? device.width : device.height);
      assert.ok(width * scale <= area.width && height * scale <= area.height && scale <= 1);
    }
  }
});

function frame(path: string): PreviewFrame {
  return { selection: { path }, channel: path, document: "<body>Site</body>", path, items: [] };
}

test("navigation holds the visible frame until its replacement is ready, including on failure", () => {
  const current = frame("/");
  const incoming = frame("/faq");
  const request = incoming.selection;
  const loading = previewNavigation({ current }, { type: "open", request });
  const staged = previewNavigation(loading, { type: "rendered", frame: incoming, request });
  assert.equal(staged.current, current);
  assert.equal(previewNavigation(staged, { type: "ready", channel: "old" }), staged);
  const failed = previewNavigation(staged, { type: "failed", request, error: { code: "timeout" } });
  assert.equal(failed.current, current);
  assert.equal(failed.failure?.request, request);
  assert.equal(previewNavigation(failed, { type: "ready", channel: incoming.channel }), failed);
  const ready = previewNavigation(staged, { type: "ready", channel: incoming.channel });
  assert.deepEqual(ready, { current: incoming });
});

test("rapid page switches skip superseded renders and preserve the last visible page", () => {
  const current = frame("/");
  const slow = frame("/blog");
  const first = previewNavigation({ current }, { type: "open", request: slow.selection });
  const second = previewNavigation(first, { type: "open", request: { path: "/shop" } });
  const final = previewNavigation(second, { type: "open", request: { path: "/faq" } });
  const next = previewNavigation(final, { type: "rendered", request: slow.selection, frame: slow });
  assert.deepEqual(next, { current, request: { path: "/faq" } });
  assert.equal(previewNavigation(next, { type: "failed", request: slow.selection, error: {} }), next);
});
