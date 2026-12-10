/**
 * Resets the hands-on demo to a known state: `npm run seed:demo`.
 *
 * Writes the same files the API's local stores read (see
 * docs/cms/demo.md): the agency document (`_agency/agency.json`), one JSON
 * file per collection for every site, each site's shop accounts
 * (`identities.json`) and placeholder media under `uploads/`. Everything
 * lives in `apps/api/data/demo`, which this script deletes and rebuilds.
 * Run the demo with `npm run dev:demo`; restart it after re-seeding, because
 * the API keeps loaded collections in memory.
 *
 * Sign in as any demo person with DEMO_PASSWORD below.
 */
import { statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@three-acts/auth/server";
import { collectionRegistry, type CmsRecord } from "@three-acts/cms-schema";
import { cloneSeedCollections, seedNow } from "@three-acts/cms-schema/seed";
import { agencyAssetPath, DEMO_PEOPLE, demoAgency } from "./demo/agency";
import { brandKits, cedarMain, fieldworkMain, northlineMain } from "./demo/brands";
import { SiteBuilder, type Collections, type DemoIdentity } from "./demo/content";
import { monogramSvg, renderPng, renderSize, renderVideo, simplePdf, toCsv, UploadWriter, type ImageKind, type Palette } from "./demo/placeholders";

/** Every demo person, agency and client alike, signs in with this password. */
export const DEMO_PASSWORD = "demo-studio-2026";

const DAY = 86_400_000;
const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(apiDir, "data", "demo");
const uploadsDir = path.join(dataDir, "uploads");
const importDir = path.join(dataDir, "import-examples");
/** The CMS dev server origin, for absolute URLs in import examples. */
const cmsOrigin = "http://localhost:5174";
const MDN_SAMPLE_VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";

const startedAt = Date.now();
const now = new Date(Math.floor(Date.now() / 60_000) * 60_000);
const clock = { now, ago: (days: number, hours = 0) => new Date(now.getTime() - days * DAY - hours * 3_600_000).toISOString() };

/** The site's data directory, as `resolveSiteDataDir()` in the API resolves it. */
function siteDir(workspace: string, site: string): string {
  const workspaceDir = path.join(dataDir, "client-workspaces", workspace);
  return site === "main" ? workspaceDir : path.join(workspaceDir, "sites", site);
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function writeSite(workspace: string, site: string, collections: Collections, identities: DemoIdentity[]) {
  const dir = siteDir(workspace, site);
  await mkdir(dir, { recursive: true });
  for (const [collectionId, records] of Object.entries(collections)) {
    await writeJson(path.join(dir, `${collectionId}.json`), { collectionId, records });
  }
  if (identities.length) await writeJson(path.join(dir, "identities.json"), { identities });
}

/** Shop accounts for the seeded customers: mostly active, some invited, a few disabled. */
function identitiesFor(workspace: string, customers: CmsRecord[], passwordHash: string): DemoIdentity[] {
  return customers.flatMap((customer, index): DemoIdentity[] => {
    if (index % 5 === 3) return [];
    const invited = index % 9 === 4;
    const lastOrderAt = typeof customer.values.lastOrderAt === "string" ? customer.values.lastOrderAt : "";
    return [{
      id: `acct-${workspace}-${String(index + 1).padStart(4, "0")}`,
      email: String(customer.values.email),
      passwordHash: invited ? null : passwordHash,
      customerId: customer.id,
      createdAt: customer.createdAt,
      disabledAt: !invited && index % 14 === 6 ? clock.ago(3 + (index % 20)) : null,
      lastSignedInAt: invited ? null : lastOrderAt || customer.modifiedAt,
      source: invited ? (index % 2 ? "invited" : "imported") : index % 3 === 0 ? "signed_up" : "checkout"
    }];
  });
}

/** `hello@studio.io` → `hello@studio.example`, so no seeded address can reach a real inbox. */
const fakeEmailDomains = (text: string) =>
  text.replace(/([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*?)(?:\.(?:co|com|org|net|ac)\.[a-z]{2}|\.[A-Za-z]{2,})(?![A-Za-z0-9.-])/g, (match, local: string, host: string) =>
    match.endsWith("threeacts.dev") || match.endsWith(".example") ? match : `${local}@${host}.example`);

/**
 * The template's own seed (the Three Acts brand: 40 articles, 43 products,
 * 400 orders and more) as the agency's own website, with its photos and
 * files made locally, its dates moved up to today and its email addresses
 * moved to `.example`.
 */
async function threeActsSite(uploads: UploadWriter, video: { src: string }, passwordHash: string): Promise<{ collections: Collections; identities: DemoIdentity[] }> {
  const seed = cloneSeedCollections();
  const shiftDays = Math.floor((now.getTime() - seedNow.getTime()) / DAY);
  const folder = "demo/three-acts/main";
  const palette: Palette = ["#24324a", "#c8553d", "#f2e9dc"];
  const images = new Map<string, { kind: ImageKind; width: number; height: number; name: string }>();
  const files = new Map<string, string>();
  const portraitCollections = new Set(["authors", "testimonials"]);
  const productCollections = new Set(["products", "product-categories", "orders"]);

  const mapPicsum = (collectionId: string) => (_match: string, seedName: string, width: string, height: string) => {
    const name = `${seedName}-${width}x${height}.png`;
    const url = uploads.url("cms-assets", `${folder}/${name}`);
    if (!images.has(url)) {
      const kind: ImageKind = portraitCollections.has(collectionId) ? "portrait" : productCollections.has(collectionId) ? "product" : "photo";
      images.set(url, { kind, width: Number(width), height: Number(height), name: seedName });
    }
    return url;
  };
  const mapCdn = (_match: string, filePath: string) => {
    const extension = path.extname(filePath).toLowerCase();
    if (extension === ".mp4" || extension === ".webm") return video.src;
    const url = uploads.url(extension === ".png" || extension === ".svg" ? "cms-assets" : "cms-documents", `${folder}/${filePath}`);
    files.set(url, filePath);
    return url;
  };
  const shiftDates = (text: string) => text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z/g, (iso) => new Date(Date.parse(iso) + shiftDays * DAY).toISOString());

  const collections: Collections = {};
  for (const [collectionId, records] of Object.entries(seed)) {
    collections[collectionId] = records.map((record) => {
      const rewrite = (values: CmsRecord["values"] | null | undefined) => {
        if (!values) return values;
        const next: CmsRecord["values"] = {};
        for (const [key, value] of Object.entries(values)) {
          if (typeof value !== "string") {
            next[key] = value;
            continue;
          }
          let text = value.replace(/https:\/\/picsum\.photos\/seed\/([^/"\\]+)\/(\d+)\/(\d+)/g, mapPicsum(collectionId));
          // A redirect's target is an address on the live site, not a file to host here.
          if (!(collectionId === "redirect-rules" && key === "targetUrl")) text = text.replace(/https:\/\/cdn\.threeacts\.dev\/([^"\\\s)]+)/g, mapCdn);
          text = text.replace(/https:\/\/interactive-examples\.mdn\.mozilla\.net\/media\/cc0-videos\/flower\.(?:mp4|webm)/g, video.src);
          if (collectionId === "site-settings" && key === "favicon") text = text.replace("https://threeacts.dev/favicon.svg", uploads.url("cms-assets", `${folder}/favicon.svg`));
          next[key] = fakeEmailDomains(shiftDates(text));
        }
        return next;
      };
      return {
        ...record,
        createdAt: shiftDates(record.createdAt),
        modifiedAt: shiftDates(record.modifiedAt),
        values: rewrite(record.values) ?? {},
        liveValues: rewrite(record.liveValues) ?? null
      };
    });
  }

  for (const [url, image] of images) {
    const size = renderSize(image.width, image.height, image.kind === "photo" ? undefined : 560);
    await uploads.write("cms-assets", url.replace("/api/uploads/cms-assets/", ""), () => renderPng(image.kind, `three-acts/${image.name}`, size.width, size.height, palette));
  }
  for (const [url, filePath] of files) {
    const name = path.basename(filePath, path.extname(filePath)).replace(/[-_]+/g, " ");
    const relative = url.replace(/^\/api\/uploads\/[^/]+\//, "");
    const bucket = url.split("/")[3];
    const extension = path.extname(filePath).toLowerCase();
    await uploads.write(bucket, relative, () =>
      extension === ".pdf" ? simplePdf(name, ["Three Acts", "A placeholder document made for the demo."])
        : extension === ".csv" ? toCsv([["path", "hits", "last seen"], ["/old-path", 120, clock.ago(3)], ["/legacy/pricing", 48, clock.ago(9)]])
          : extension === ".svg" ? monogramSvg("TA", palette)
            : renderPng("photo", `three-acts/${name}`, 960, 640, palette));
  }
  await uploads.write("cms-assets", `${folder}/favicon.svg`, () => monogramSvg("TA", palette, 512));

  return { collections, identities: identitiesFor("three-acts", collections.customers ?? [], passwordHash) };
}

/** CSV files to try each import with, written next to the data. */
async function writeImportExamples(uploads: UploadWriter) {
  await mkdir(importDir, { recursive: true });
  const productImages = await Promise.all(["Kenya Kiambu AA", "Guatemala Huehuetenango", "Cold brew bottle"].map(async (name, index) => {
    const size = renderSize(1200, 1200, 560);
    const { url } = await uploads.write("cms-assets", `demo/import/${name.toLowerCase().replace(/\s+/g, "-")}.png`, () => renderPng("product", `import/${name}`, size.width, size.height, cedarMain.palette));
    return { name, url: `${cmsOrigin}${url}`, index };
  }));
  const examples: Record<string, Array<Array<string | number | boolean>>> = {
    // Cedar House › Main website › Ecommerce › Products › Import
    "cedar-house-products.csv": [
      ["Name", "SKU", "Price", "Stock", "Category", "Image", "Description"],
      ["Kenya Kiambu AA, 250 g", "CH-SIN-101", 22, 40, "Single origins", productImages[0].url, "Blackcurrant, grapefruit and a syrupy body."],
      ["Guatemala Huehuetenango, 250 g", "CH-SIN-102", 18.5, 55, "Single origins", productImages[1].url, "Milk chocolate, red apple and almond."],
      ["Cold brew bottle, 750 ml", "CH-BRE-103", 24, 12, "Brewing gear", productImages[2].url, "A glass bottle with a steel filter for overnight cold brew."],
      ["Holiday blend, 250 g", "CH-BLE-104", 17, "", "Seasonal", "", "Spiced plum and dark chocolate. Only in December."]
    ],
    // Northline Goods › Main website › Settings › Redirects › Import
    "northline-redirects.csv": [
      ["Old path", "New path", "Type"],
      ["/shop/ridge-tent", "/shop/ridge-2-tent", "301"],
      ["/shop/wool-throw", "/shop/wool-camp-blanket", "301"],
      ["/repair-form", "/repair", "301"],
      ["/summer", "/shop?collection=summer", "302"],
      ["/repairs", "/repair", "301"]
    ],
    // Fieldwork Studio › Main website › Pages › Import
    "fieldwork-page-seo.csv": [
      ["URL", "Title", "Description", "Social title"],
      ["https://fieldwork.example/work", "Selected work | Fieldwork Studio", "Libraries, homes and community buildings designed to age well.", "Fieldwork Studio: selected work"],
      ["/practice", "About the practice | Fieldwork Studio", "A small architecture studio with two partners and a team of nine.", ""],
      ["/careers", "Careers at Fieldwork", "Join a small studio that draws by hand and builds to last.", ""],
      ["/events", "Talks and open studios", "Upcoming talks, open studio evenings and exhibitions.", ""]
    ],
    // Cedar House › Journal › Forms › Newsletter › Import
    "cedar-journal-newsletter-backup.csv": [
      ["Name", "Email", "Signed up"],
      ...Array.from({ length: 12 }, (_, index) => [`Reader ${index + 1}`, `reader${index + 1}@letterbox.example`, clock.ago(400 - index * 20)])
    ],
    // Northline Goods › Main website › People › Import
    "northline-people.csv": [
      ["Full name", "Email address", "Phone", "Customer since"],
      ["Avery Lindgren", "avery.lindgren@mail.example", "+1 555 0142", clock.ago(900)],
      ["Basil Okonkwo", "basil@inbox.example", "", clock.ago(700)],
      ["Celeste Marchetti", "celeste.m@post.example", "+1 555 0177", clock.ago(650)],
      ["Dmitri Albescu", "dmitri.albescu@mail.example", "", ""]
    ],
    // Any site › CMS › Articles › Import (a CMS collection import)
    "articles.csv": [
      ["Title", "Slug", "Excerpt", "Body", "Author", "Category", "Published at", "Tags"],
      ["Five things we learned at the coffee expo", "five-things-coffee-expo", "Roasters, gadgets and a lot of oat milk.", "We spent two days at the expo.\n\n## What stood out\n\n- Smaller roasters\n- Better decaf\n- Fewer gadgets", "hannah-reid", "cafes-and-events", clock.ago(2), "events, industry"],
      ["Brewing with a siphon", "brewing-with-a-siphon", "Theatrical, fiddly and surprisingly clean.", "The siphon makes a very clean cup.\n\n## You'll need\n\n- A siphon\n- A burner\n- Patience", "daniel-okoye", "brewing-guides", clock.ago(1), "brewing, siphon"]
    ]
  };
  for (const [name, rows] of Object.entries(examples)) await writeFile(path.join(importDir, name), toCsv(rows), "utf8");
  return Object.keys(examples);
}

async function apiIsRunning(): Promise<boolean> {
  try {
    const response = await fetch("http://localhost:5175/api/health", { signal: AbortSignal.timeout(500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function main() {
  // Only ever delete the demo directory itself.
  if (path.basename(dataDir) !== "demo" || path.basename(path.dirname(dataDir)) !== "data") throw new Error(`Refusing to reset ${dataDir}`);
  await rm(dataDir, { recursive: true, force: true });
  await mkdir(dataDir, { recursive: true });
  const uploads = new UploadWriter(uploadsDir);

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const videoFile = path.join(uploadsDir, "cms-assets", "demo", "shared", "placeholder-film.mp4");
  await mkdir(path.dirname(videoFile), { recursive: true });
  const localVideo = renderVideo(videoFile);
  const video = localVideo
    ? { src: uploads.url("cms-assets", "demo/shared/placeholder-film.mp4"), contentType: "video/mp4", size: statSync(videoFile).size }
    : { src: MDN_SAMPLE_VIDEO, contentType: "video/mp4", size: 1_100_000 };

  // The agency, its logos and the site previews on the dashboard.
  const agency = demoAgency(now, passwordHash);
  await writeJson(path.join(dataDir, "_agency", "agency.json"), { version: 1, document: agency });
  const palettes: Record<string, Palette> = { "cedar-house": cedarMain.palette, "fieldwork-studio": fieldworkMain.palette, "northline-goods": northlineMain.palette, "three-acts": ["#24324a", "#c8553d", "#f2e9dc"] };
  for (const workspace of agency.workspaces) {
    const palette = palettes[workspace.key];
    const initials = workspace.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
    await uploads.write("_agency", agencyAssetPath.logo(workspace.key).replace("_agency/", ""), () => monogramSvg(initials, palette));
    for (const site of workspace.sites) {
      if (!site.previewImageUrl) continue;
      const kit = brandKits.find((candidate) => candidate.workspace === workspace.key && candidate.site === site.slug);
      await uploads.write("_agency", agencyAssetPath.preview(workspace.key, site.slug).replace("_agency/", ""), () => renderPng("preview", `${workspace.key}/${site.slug}`, 960, 600, kit?.palette ?? palette));
    }
  }

  const problems: string[] = [];
  const summary: string[] = [];
  const count = (collections: Collections) => Object.values(collections).reduce((sum, records) => sum + records.length, 0);

  const threeActs = await threeActsSite(uploads, video, passwordHash);
  await writeSite("three-acts", "main", threeActs.collections, threeActs.identities);
  summary.push(`three-acts/main: ${count(threeActs.collections)} records, ${threeActs.identities.length} shop accounts`);

  for (const kit of brandKits) {
    const builder = new SiteBuilder(kit, uploads, clock, video, passwordHash);
    await builder.build();
    problems.push(...builder.problems);
    await writeSite(kit.workspace, kit.site, builder.collections, builder.identities);
    summary.push(`${kit.workspace}/${kit.site}: ${count(builder.collections)} records, ${builder.identities.length} shop accounts`);
  }
  // Cedar House › Wholesale was added minutes ago and has nothing in it yet.
  await mkdir(siteDir("cedar-house", "wholesale"), { recursive: true });
  summary.push("cedar-house/wholesale: empty (brand-new site)");

  const imports = await writeImportExamples(uploads);

  const known = new Set(collectionRegistry.map((collection) => collection.id));
  const unknown = Object.keys(threeActs.collections).filter((id) => !known.has(id));
  if (unknown.length) problems.push(`Collections missing from the registry: ${unknown.join(", ")}`);

  console.log(`Demo data reset in ${path.relative(process.cwd(), dataDir) || dataDir} (${((Date.now() - startedAt) / 1000).toFixed(1)}s)`);
  for (const line of summary) console.log(`  ${line}`);
  console.log(`  ${uploads.count} placeholder files${localVideo ? "" : " (ffmpeg not found: videos use a public-domain sample clip)"}`);
  console.log(`  Import examples: ${path.relative(process.cwd(), importDir)}/{${imports.join(",")}}`);
  console.log(`\nSign in at ${cmsOrigin} with any demo person and the password "${DEMO_PASSWORD}", e.g. ${DEMO_PEOPLE.cameron.email} (agency owner).`);
  if (await apiIsRunning()) console.log("\nThe API is running: restart `npm run dev:demo` so it reads the fresh data.");
  if (problems.length) {
    console.error(`\n${problems.length} value(s) don't match the registry:`);
    for (const problem of problems.slice(0, 40)) console.error(`  ${problem}`);
    process.exitCode = 1;
  }
}

await main();
