import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const repository = "Three-Acts/three-acts-sdk";
const root = process.cwd();
const destination = join(root, ".platform", "releases");
const local = process.env.THREE_ACTS_RELEASE_DIR;
const offline = process.env.THREE_ACTS_RELEASE_OFFLINE === "1";
const token = process.env.THREE_ACTS_RELEASE_READ_TOKEN?.trim();
const { release, artifacts } = JSON.parse(await readFile(join(root, "platform-release.json"), "utf8"));

if (typeof release !== "string" || !/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(release)) {
  throw new Error("platform-release.json must pin an exact SDK release tag.");
}
const version = release.slice(1);
const allowed = new Set([`three-acts-sdk-${version}.tgz`, `three-acts-authoring-${version}.tgz`]);
if (!artifacts || typeof artifacts !== "object" || !Object.hasOwn(artifacts, `three-acts-sdk-${version}.tgz`)) {
  throw new Error("platform-release.json must pin the SDK archive digest.");
}
for (const [name, digest] of Object.entries(artifacts)) {
  if (!allowed.has(name) || typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest)) {
    throw new Error("Platform artifact names and SHA-256 digests must match the pinned release.");
  }
}

async function matchesDigest(path, expected) {
  try {
    return createHash("sha256").update(await readFile(path)).digest("hex") === expected;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function githubApi(url, accept) {
  const response = await fetch(url, {
    headers: { Accept: accept, Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    signal: AbortSignal.timeout(60_000)
  });
  if (!response.ok) throw new Error(`GitHub SDK release request failed (HTTP ${response.status}). Check SDK release read access.`);
  return response;
}

let assets;
async function acquire(name, target, stage) {
  if (local) return copyFile(resolve(local, name), target);
  if (offline) throw new Error(`Verified platform archive is missing in offline mode: ${name}`);

  if (token) {
    assets ??= (await (await githubApi(`https://api.github.com/repos/${repository}/releases/tags/${release}`, "application/vnd.github+json")).json()).assets;
    const asset = assets.find((candidate) => candidate.name === name);
    if (!asset || !Number.isSafeInteger(asset.id)) throw new Error(`SDK release ${release} is missing ${name}.`);
    const response = await githubApi(`https://api.github.com/repos/${repository}/releases/assets/${asset.id}`, "application/octet-stream");
    await writeFile(target, new Uint8Array(await response.arrayBuffer()));
    return;
  }

  const result = spawnSync("gh", ["release", "download", release, "--repo", repository, "--pattern", name, "--dir", stage], { stdio: "inherit" });
  if (result.error?.code === "ENOENT") {
    throw new Error("Install GitHub CLI or set THREE_ACTS_RELEASE_READ_TOKEN with read access to the private SDK release.");
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Could not download ${name}. Check SDK release read access.`);
}

await mkdir(destination, { recursive: true });
const stage = await mkdtemp(join(destination, ".incoming-"));
try {
  for (const [name, digest] of Object.entries(artifacts)) {
    const finalPath = join(destination, name);
    if (await matchesDigest(finalPath, digest)) continue;
    const stagedPath = join(stage, name);
    await acquire(name, stagedPath, stage);
    if (!(await matchesDigest(stagedPath, digest))) throw new Error(`Platform archive SHA-256 mismatch: ${name}`);
    await rename(stagedPath, finalPath);
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
console.log(`Verified Three Acts platform release ${release}.`);
