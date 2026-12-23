import assert from "node:assert/strict";
import test from "node:test";
import { createRestCmsBackend, type RestCmsBackendOptions } from "../src/cms/rest-backend";
import { CmsError, type PreparedAssetUpload } from "../src/cms/types";

test("the CMS returns the public media reference only after Cloudflare accepts the file", async (t) => {
  const file = new File(["test bytes"], "poster.png", { type: "image/png" });
  const target: PreparedAssetUpload = {
    mode: "direct",
    uploadUrl: "https://example.r2.cloudflarestorage.com/media/object?signature=fixture",
    headers: { "Content-Type": "image/png", "If-None-Match": "*" },
    asset: { path: "client/media/object", url: "https://media.example.test/client/media/object", fileName: file.name, size: file.size }
  };
  const apiFetch: RestCmsBackendOptions["apiFetch"] = async <T>(path: `/${string}`, init?: RequestInit) => {
    assert.equal(path, "/cms/collections/articles/assets/coverImage");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), { mode: "prepare", fileName: file.name, contentType: file.type, size: file.size });
    return target as T;
  };
  let status = 403;
  const put = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, target.uploadUrl);
    assert.equal(init?.method, "PUT");
    assert.deepEqual(init?.headers, target.headers);
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.body, file);
    return new Response(null, { status });
  });
  const backend = createRestCmsBackend({ apiFetch });
  await assert.rejects(
    backend.storage.uploadAsset("articles", "coverImage", file),
    (error) => error instanceof CmsError && error.code === "unavailable"
  );
  assert.equal(put.mock.callCount(), 1);

  status = 200;
  assert.deepEqual(await backend.storage.uploadAsset("articles", "coverImage", file), target.asset);
  assert.equal(put.mock.callCount(), 2);
});

test("an empty file is refused in plain words before anything is requested", async () => {
  const backend = createRestCmsBackend({ apiFetch: async () => assert.fail("nothing should be requested") });
  await assert.rejects(backend.storage.uploadAsset("articles", "coverImage", new File([], "blank.png")), /“blank\.png” is empty\. Choose another file\./);
});
