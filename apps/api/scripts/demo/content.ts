import {
  applyComputedFields,
  collectionRegistry,
  serializeFileValue,
  serializeImageGallery,
  serializeImageValue,
  serializeLinkValue,
  serializeVideoValue,
  validateFieldValue,
  type CmsRecord,
  type CmsRecordValue,
  type ImageValue,
  type PublishStatus
} from "@three-acts/cms-schema";
import { createRandom } from "@three-acts/cms-schema/seed";
import { renderPng, renderSize, simplePdf, toCsv, type ImageKind, type Palette, type UploadWriter } from "./placeholders";

/**
 * Builds one demo site's records from a brand kit: every registry collection
 * the kit has content for, plus the site's shop accounts (People). Dates are
 * relative to the demo clock, so "2 hours ago" stays true on every reset.
 */

export type Collections = Record<string, CmsRecord[]>;

/** A shop account, as `identities.json` stores it (see apps/api/api/_lib/auth/identity-store.ts). */
export type DemoIdentity = {
  id: string;
  email: string;
  passwordHash: string | null;
  customerId: string;
  createdAt: string;
  disabledAt: string | null;
  lastSignedInAt: string | null;
  source: "signed_up" | "checkout" | "imported" | "invited";
};

type Topic = "general" | "orders" | "shipping" | "returns" | "products" | "account";
type FormKind = "contact" | "newsletter" | "inquiry";

export type ArticleSpec = { title: string; excerpt: string; category: number; tags: string; author?: number; featured?: boolean };
export type ProductSpec = { title: string; category: number; price: number; short: string; tags: string; weight?: number; compareAt?: number; stock?: number };
export type CaseStudySpec = { title: string; client: number; services: number[]; sector: "hospitality" | "community"; summary: string; weeks: number; results: Array<[string, number, string]> };
export type ExampleSpec = { title: string; summary: string; client: number; services: number[]; format: "case-study" | "launch-note" | "process"; weeks: number; tags: string };

export type BrandKit = {
  workspace: string;
  site: string;
  /** The brand as visitors see it, e.g. "Cedar House Coffee". */
  name: string;
  domain: string;
  palette: Palette;
  seed: number;
  description: string;
  twitter: string;
  locale: string;
  analytics: { provider: "none" | "plausible" | "ga4" | "fathom"; id: string; consent: boolean };
  orderPrefix: string;
  authors: Array<{ name: string; role: string; bio: string }>;
  categories: Array<{ name: string; description: string }>;
  articles: ArticleSpec[];
  /** Body building blocks for articles, mixed per article. */
  prose: { paragraphs: string[]; headings: string[]; bullets: string[]; quotes: string[] };
  faqs: Array<[Topic, string, string]>;
  testimonials: Array<[name: string, title: string, quote: string, rating: number]>;
  shop?: {
    categories: Array<{ name: string; description: string }>;
    products: ProductSpec[];
    paragraphs: string[];
    discounts: Array<{ code: string; description: string; type: "percentage" | "fixed_amount" | "free_shipping"; amount: number; minimum?: number; limit?: number; active: boolean; startsDaysAgo: number; endsInDays?: number }>;
    reviewNotes: string[];
    freeShippingOver: number;
    shipping: number;
  };
  studio?: {
    clients: Array<[name: string, website: string]>;
    services: Array<[name: string, description: string]>;
    caseStudies: CaseStudySpec[];
    examples: ExampleSpec[];
    paragraphs: string[];
  };
  pages: Array<[name: string, path: string, metaTitle: string, metaDescription: string]>;
  redirects: Array<[from: string, to: string, code: "301" | "302" | "307" | "308", notes: string]>;
  messages: { contact: string[]; inquiry: string[] };
  forms: FormKind[];
  cities: Array<[city: string, country: string, postal: string]>;
  sizes: { customers: number; orders: number; reviews: number; submissions: number; unusedAssets: number };
  /** Which site settings state to show: published, or edited with a live version. */
  settingsStatus: PublishStatus;
};

const FIRST = ["Amara", "Ben", "Chiara", "Dev", "Elif", "Farid", "Grace", "Hiro", "Ines", "Jonas", "Kofi", "Leila", "Mateo", "Nadia", "Owen", "Priya", "Quinn", "Rosa", "Samir", "Tessa", "Uma", "Viktor", "Wren", "Yusuf", "Zara", "Aiden", "Bea", "Callum", "Dalia", "Emeka", "Freya", "Gus", "Hana", "Isak", "Jada", "Kenji", "Lucia", "Malik", "Noor", "Oscar", "Pia", "Ravi", "Sienna", "Theo", "Vera", "Will", "Ximena", "Yara", "Zane", "Ada", "Bruno", "Cleo", "Dario", "Esme", "Felix", "Gemma", "Hugo", "Ivy", "Joel", "Kira"];
const LAST = ["Abara", "Bergstrom", "Castillo", "Duarte", "Eklund", "Fontaine", "Garrido", "Haddad", "Ishikawa", "Jensen", "Kowalski", "Laurent", "Novak", "Okafor", "Petrova", "Quaresma", "Rahman", "Sato", "Tanaka", "Ueda", "Varga", "Whitlock", "Xu", "Yilmaz", "Zielinski", "Adeyemi", "Brennan", "Calder", "Ellery", "Fairweather", "Gallo", "Holloway", "Iqbal", "Kaur", "Lindqvist", "Moreau", "Nakamura", "Oyelaran", "Pereira", "Quinlan", "Rossi", "Sandoval", "Thorne", "Ulloa", "Vance", "Wexley", "Yates", "Achterberg", "Bianchi", "Coelho"];
const MAIL_DOMAINS = ["mail.example", "inbox.example", "post.example", "letterbox.example", "fastmail.example"];
const STREETS = ["Alder Street", "Birch Lane", "Canal Road", "Dock Street", "Elm Row", "Ferry Lane", "Granary Court", "Harbour View", "Iron Bridge Road", "Juniper Way", "Kiln Lane", "Linden Avenue", "Mill Race", "North Quay", "Orchard Close", "Pine Terrace", "Quarry Hill", "Rope Walk", "Saddler Street", "Tannery Yard"];

const REVIEW_COPY: Record<number, Array<[string, string]>> = {
  5: [["Exactly what I hoped for", "Arrived quickly and it's even better in person. Already planning the next order."], ["Buying another as a gift", "Quality is excellent and the packaging made it feel special."], ["Five stars, no notes", "Does what it says, beautifully made, and the team answered my question within the hour."], ["A new favourite", "We use it every single day. Worth every cent."]],
  4: [["Really good, small quibble", "Lovely quality. Delivery took a day longer than promised but it was worth the wait."], ["Solid choice", "Very happy overall. The colour is a touch darker than the photos."], ["Would recommend", "Good value and well made. Instructions could be clearer."]],
  3: [["Fine, not amazing", "It's okay. I expected a bit more for the price."], ["Mixed feelings", "Works as described but the finish isn't as nice as I hoped."]],
  2: [["Not for me", "Didn't suit what I needed. Returns were easy, to be fair."]],
  1: [["Arrived damaged", "The box was crushed and the item was scratched. Waiting to hear back about a replacement."]]
};

const slugify = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const pad = (value: number, width: number) => String(value).padStart(width, "0");
const roundMoney = (value: number) => Math.round(value * 100) / 100;

const registryById = new Map(collectionRegistry.map((collection) => [collection.id, collection]));

/** Status for the `index`th record of a content collection: mostly live, with every other state represented. */
export function contentStatus(index: number, total: number): { status: PublishStatus; live: boolean } {
  if (total >= 6 && index === total - 1) return { status: "draft", live: false };
  if (index % 11 === 4) return { status: "draft", live: true };
  if (index % 13 === 6) return { status: "queued_to_publish", live: true };
  if (index % 9 === 7) return { status: "queued_to_publish", live: false };
  if (index % 17 === 9) return { status: "not_published", live: false };
  return { status: "published", live: true };
}

export class SiteBuilder {
  readonly collections: Collections = {};
  readonly identities: DemoIdentity[] = [];
  readonly problems: string[] = [];
  private readonly random: () => number;
  private readonly media = new Map<string, CmsRecord>();
  private mediaCount = 0;

  constructor(
    readonly kit: BrandKit,
    private readonly uploads: UploadWriter,
    private readonly clock: { now: Date; ago: (days: number, hours?: number) => string },
    private readonly video: { src: string; contentType: string; size: number },
    private readonly accountPasswordHash: string
  ) {
    this.random = createRandom(kit.seed);
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)];
  }

  private int(min: number, max: number): number {
    return min + Math.floor(this.random() * (max - min + 1));
  }

  private get folder(): string {
    return `demo/${this.kit.workspace}/${this.kit.site}`;
  }

  /** Adds a record, filling computed fields and checking every value against the registry. */
  add(collectionId: string, input: { id: string; status?: PublishStatus; createdAt: string; modifiedAt?: string; values: Record<string, CmsRecordValue>; live?: Record<string, CmsRecordValue> | null }): CmsRecord {
    const collection = registryById.get(collectionId);
    if (!collection) throw new Error(`Unknown collection ${collectionId}`);
    const status = input.status ?? (collection.mode === "data" || collection.mode === "readonly" ? "not_published" : "published");
    const values = applyComputedFields(collection, { ...input.values });
    // A published record's live version is its current one; only drafts and queued edits keep an older live copy.
    const liveSource = status === "published" ? values : input.live ?? null;
    const liveValues = status === "not_published" || !liveSource ? null : applyComputedFields(collection, { ...liveSource });
    const enforce = status === "published" || status === "queued_to_publish";
    for (const field of collection.fields) {
      if (field.type === "readonly") continue;
      try {
        validateFieldValue(field, values[field.key] ?? "", enforce);
      } catch (error) {
        this.problems.push(`${this.kit.workspace}/${this.kit.site} ${collectionId}/${input.id}.${field.key}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const record: CmsRecord = { id: input.id, publishStatus: status, createdAt: input.createdAt, modifiedAt: input.modifiedAt ?? input.createdAt, values, liveValues };
    (this.collections[collectionId] ??= []).push(record);
    return record;
  }

  /** Renders a placeholder image, registers it in the media library and returns its field value. */
  async image(kind: ImageKind, name: string, width: number, height: number, alt: string, options: { uploadedDaysAgo?: number; license?: string } = {}): Promise<ImageValue> {
    const size = renderSize(width, height, kind === "product" || kind === "portrait" ? 560 : undefined);
    const fileName = `${slugify(name)}.png`;
    const { url, size: bytes } = await this.uploads.write("cms-assets", `${this.folder}/${fileName}`, () => renderPng(kind, `${this.kit.workspace}/${this.kit.site}/${name}`, size.width, size.height, this.kit.palette));
    const value: ImageValue = { src: url, fileName, size: bytes, width: size.width, height: size.height, alt };
    this.registerAsset(url, fileName, "image/png", bytes, { width: size.width, height: size.height, alt, uploadedDaysAgo: options.uploadedDaysAgo, license: options.license });
    return value;
  }

  /** A one-page PDF in the documents bucket, registered in the media library. */
  async pdf(name: string, title: string, lines: string[], uploadedDaysAgo?: number): Promise<{ src: string; fileName: string; size: number; contentType: string }> {
    const fileName = `${slugify(name)}.pdf`;
    const { url, size } = await this.uploads.write("cms-documents", `${this.folder}/${fileName}`, () => simplePdf(title, lines));
    this.registerAsset(url, fileName, "application/pdf", size, { uploadedDaysAgo });
    return { src: url, fileName, size, contentType: "application/pdf" };
  }

  /** A CSV in the documents bucket, registered in the media library. */
  async csv(name: string, rows: Array<Array<string | number | boolean>>, uploadedDaysAgo?: number): Promise<string> {
    const fileName = `${slugify(name)}.csv`;
    const { url, size } = await this.uploads.write("cms-documents", `${this.folder}/${fileName}`, () => toCsv(rows));
    this.registerAsset(url, fileName, "text/csv", size, { uploadedDaysAgo });
    return url;
  }

  private registerAsset(url: string, fileName: string, fileType: string, fileSize: number, meta: { width?: number; height?: number; alt?: string; uploadedDaysAgo?: number; license?: string }) {
    if (this.media.has(url)) return;
    this.mediaCount += 1;
    const index = this.mediaCount;
    const id = `media-${pad(index, 4)}`;
    const uploadedAt = this.clock.ago(meta.uploadedDaysAgo ?? this.int(2, 240), this.int(0, 9));
    const isImage = fileType.startsWith("image/");
    // Some images are missing alt text and a couple are marked sensitive, so the library's filters have something to find.
    const alt = isImage && index % 9 !== 5 ? meta.alt ?? "" : "";
    const license = meta.license ?? (index % 7 === 3 ? "licensed" : index % 11 === 6 ? "creative_commons" : index % 19 === 8 ? "unknown" : "owned");
    const record = this.add("media-library", {
      id,
      createdAt: uploadedAt,
      values: {
        assetName: fileName,
        altText: alt,
        license,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
        sensitive: index % 23 === 12,
        file: url,
        fileType,
        fileSize,
        uploadedAt,
        assetId: id
      }
    });
    this.media.set(url, record);
  }

  /** Images uploaded to the library but not used by any record yet. */
  async unusedAssets(subjects: string[]): Promise<void> {
    for (let index = 0; index < this.kit.sizes.unusedAssets; index += 1) {
      const subject = subjects[index % subjects.length];
      const kind: ImageKind = index % 4 === 3 ? "portrait" : "photo";
      await this.image(kind, `unused ${subject} ${index + 1}`, kind === "portrait" ? 800 : 1600, kind === "portrait" ? 1000 : 1067, `${subject}, alternate take`, { uploadedDaysAgo: this.int(1, 30) });
    }
  }

  private articleBody(spec: ArticleSpec, index: number): string {
    const { paragraphs, headings, bullets, quotes } = this.kit.prose;
    const take = (list: string[], offset: number) => list[(index * 3 + offset) % list.length];
    const blocks = [
      `${spec.excerpt} ${take(paragraphs, 0)}`,
      `## ${take(headings, 0)}`,
      take(paragraphs, 1),
      take(paragraphs, 2),
      [take(bullets, 0), take(bullets, 1), take(bullets, 2)].map((item) => `- ${item}`).join("\n"),
      `## ${take(headings, 1)}`,
      take(paragraphs, 3),
      `> ${take(quotes, 0)}`,
      `${take(paragraphs, 4)} **${take(bullets, 3)}** is where most people start. [Get in touch](/contact) if you have questions.`
    ];
    return blocks.join("\n\n");
  }

  async build(): Promise<void> {
    const { kit } = this;
    const ago = this.clock.ago;
    // The shared placeholder film is in every site's library, so the Videos filter has something in it.
    this.registerAsset(this.video.src, "placeholder-film.mp4", this.video.contentType, this.video.size, { width: 640, height: 360, uploadedDaysAgo: 60 });

    // --- Authors, categories, articles ---------------------------------------
    const authorSlugs: string[] = [];
    for (const [index, author] of kit.authors.entries()) {
      const slug = slugify(author.name);
      authorSlugs.push(slug);
      const avatar = await this.image("portrait", `author ${author.name}`, 400, 400, `Portrait of ${author.name}`);
      const first = author.name.split(" ")[0].toLowerCase();
      this.add("authors", {
        id: `author-${slug}`,
        status: index === kit.authors.length - 1 && kit.authors.length > 3 ? "draft" : "published",
        live: index === kit.authors.length - 1 && kit.authors.length > 3 ? null : undefined,
        createdAt: ago(400 - index * 20),
        modifiedAt: ago(30 + index * 7),
        values: { name: author.name, slug, role: author.role, bio: author.bio, avatar: serializeImageValue(avatar), email: `${first}@${kit.domain}`, websiteUrl: "", xHandle: index % 2 === 0 ? `@${first}${slugify(kit.name).split("-")[0]}` : "", instagramHandle: index % 3 === 1 ? `@${first}.makes` : "", linkedinUrl: "" }
      });
    }
    const categorySlugs: string[] = [];
    for (const [index, category] of kit.categories.entries()) {
      const slug = slugify(category.name);
      categorySlugs.push(slug);
      this.add("article-categories", { id: `article-category-${slug}`, createdAt: ago(420 - index), modifiedAt: ago(60 - index * 5), values: { name: category.name, slug, description: category.description, sortOrder: (index + 1) * 10 } });
    }
    const articleCount = kit.articles.length;
    for (const [index, spec] of kit.articles.entries()) {
      // Newest first in the kit; published dates step back about a week each.
      const age = 2 + index * 6 + this.int(0, 3);
      const slug = slugify(spec.title);
      const cover = await this.image("photo", `${slug} cover`, 1600, 900, `${spec.title}: cover image`);
      const values: Record<string, CmsRecordValue> = {
        title: spec.title,
        slug,
        excerpt: spec.excerpt,
        body: this.articleBody(spec, index),
        coverImage: serializeImageValue(cover),
        author: authorSlugs[(spec.author ?? index) % Math.max(1, authorSlugs.length - 1)],
        category: categorySlugs[spec.category % categorySlugs.length],
        tags: spec.tags,
        publishedAt: ago(age),
        featured: Boolean(spec.featured),
        seoTitle: index % 3 === 0 ? `${spec.title} | ${kit.name}` : "",
        seoDescription: index % 3 === 0 ? spec.excerpt : ""
      };
      const { status, live } = contentStatus(index, articleCount);
      const previous = { ...values, excerpt: spec.excerpt.split(". ")[0].replace(/\.?$/, "."), seoDescription: "" };
      this.add("articles", { id: `article-${slug}`, status, live: live ? previous : null, createdAt: ago(age + 3), modifiedAt: ago(status === "published" ? age : this.int(0, 2), this.int(1, 20)), values });
    }

    // --- FAQs and testimonials ------------------------------------------------
    for (const [index, [topic, question, answer]] of kit.faqs.entries()) {
      const { status, live } = contentStatus(index, kit.faqs.length);
      const values = { question, answer, topic, sortOrder: (index + 1) * 10 };
      this.add("faqs", { id: `faq-${pad(index + 1, 2)}`, status, live: live ? values : null, createdAt: ago(300 - index * 4), modifiedAt: ago(status === "published" ? 40 - index : 1, index), values });
    }

    // --- Shop -----------------------------------------------------------------
    const products: Array<{ slug: string; sku: string; title: string; price: number; image: string }> = [];
    if (kit.shop) {
      const shop = kit.shop;
      const shopCategorySlugs: string[] = [];
      for (const [index, category] of shop.categories.entries()) {
        const slug = slugify(category.name);
        shopCategorySlugs.push(slug);
        const image = await this.image("product", `category ${category.name}`, 1600, 900, category.name);
        this.add("product-categories", { id: `product-category-${slug}`, createdAt: ago(380 - index), modifiedAt: ago(45 - index * 3), values: { name: category.name, slug, description: category.description, image: serializeImageValue(image), sortOrder: (index + 1) * 10 } });
      }
      for (const [index, spec] of shop.products.entries()) {
        const slug = slugify(spec.title);
        const categorySlug = shopCategorySlugs[spec.category];
        const sku = `${kit.orderPrefix}-${categorySlug.slice(0, 3).toUpperCase()}-${pad(index + 1, 3)}`;
        const imageCount = 1 + (index % 3);
        const images: ImageValue[] = [];
        for (let shot = 1; shot <= imageCount; shot += 1) {
          images.push(await this.image("product", `${slug} ${shot}`, 1200, 1200, shot === 1 ? spec.title : `${spec.title}, detail ${shot}`));
        }
        const stock = spec.stock ?? this.int(0, 140);
        const availability = index === 5 ? "preorder" : index === shop.products.length - 2 ? "discontinued" : stock === 0 ? "out_of_stock" : stock < 12 ? "low_stock" : "in_stock";
        const description = [spec.short, `## Details`, shop.paragraphs[index % shop.paragraphs.length], shop.paragraphs[(index + 2) % shop.paragraphs.length], `- ${spec.tags.split(",").map((tag) => tag.trim()).join("\n- ")}`].join("\n\n");
        const specSheet = index % 4 === 1 ? await this.pdf(`${slug} spec sheet`, `${spec.title}: specification`, [`SKU ${sku}`, `Price ${spec.price.toFixed(2)} USD`, spec.short, "Care: see the product page for full guidance."]) : null;
        const values: Record<string, CmsRecordValue> = {
          title: spec.title,
          slug,
          sku,
          category: categorySlug,
          price: spec.price,
          compareAtPrice: spec.compareAt ?? 0,
          currency: "USD",
          inventory: stock,
          availability,
          shortDescription: spec.short,
          description,
          images: serializeImageGallery(images),
          productVideo: index % 6 === 2 ? serializeVideoValue({ src: this.video.src, fileName: `${slug}-in-use.mp4`, contentType: this.video.contentType, size: this.video.size }) : "",
          specSheet: specSheet ? serializeFileValue(specSheet) : "",
          weightGrams: spec.weight ?? this.int(120, 2400),
          tags: spec.tags,
          featured: index % 5 === 0
        };
        const { status, live } = contentStatus(index, shop.products.length);
        this.add("products", { id: `product-${slug}`, status, live: live ? { ...values, price: spec.compareAt ? spec.compareAt : values.price } : null, createdAt: ago(360 - index * 9), modifiedAt: ago(status === "published" ? 20 + index : this.int(0, 3), this.int(0, 12)), values });
        products.push({ slug, sku, title: spec.title, price: spec.price, image: images[0].src });
      }
      for (const [index, discount] of shop.discounts.entries()) {
        this.add("discount-codes", {
          id: `discount-${discount.code.toLowerCase()}`,
          createdAt: ago(discount.startsDaysAgo + 3),
          values: {
            code: discount.code,
            description: discount.description,
            discountType: discount.type,
            amount: discount.amount,
            minimumSubtotal: discount.minimum ?? 0,
            usageLimit: discount.limit ?? 0,
            timesUsed: 0,
            startsAt: ago(discount.startsDaysAgo),
            endsAt: discount.endsInDays === undefined ? "" : ago(-discount.endsInDays),
            active: discount.active
          },
          modifiedAt: ago(index)
        });
      }
      this.buildCustomersAndOrders(products);
      this.buildReviews(products);
    }

    for (const [index, [name, title, quote, rating]] of kit.testimonials.entries()) {
      const avatar = await this.image("portrait", `testimonial ${name}`, 400, 400, name);
      const { status, live } = contentStatus(index, kit.testimonials.length);
      const values = { customerName: name, quote, customerTitle: title, company: title.includes(",") ? title.split(",").slice(1).join(",").trim() : "", avatar: serializeImageValue(avatar), rating: String(rating), product: products.length ? products[(index * 3) % products.length].slug : "", featured: index < 3, sortOrder: (index + 1) * 10 };
      this.add("testimonials", { id: `testimonial-${pad(index + 1, 2)}`, status, live: live ? values : null, createdAt: ago(250 - index * 11), modifiedAt: ago(status === "published" ? 30 : 1), values });
    }

    // --- Studio: clients, services, case studies, composer examples -------------
    if (kit.studio) await this.buildStudio(kit.studio);

    // --- Forms, pages, redirects, settings --------------------------------------
    await this.buildSubmissions();
    await this.buildPages();
    await this.buildRedirects();
    await this.buildSettings();
    await this.unusedAssets(kit.categories.map((category) => category.name));
  }

  private customerEmail(first: string, last: string, index: number): string {
    const local = index % 4 === 0 ? `${first[0]}${last}` : index % 4 === 1 ? `${first}.${last}` : index % 4 === 2 ? `${first}${index}` : `${first}_${last[0]}`;
    return `${slugify(local).replace(/-/g, ".")}@${MAIL_DOMAINS[index % MAIL_DOMAINS.length]}`;
  }

  private buildCustomersAndOrders(products: Array<{ slug: string; sku: string; title: string; price: number; image: string }>) {
    const { kit } = this;
    const shop = kit.shop!;
    const ago = this.clock.ago;
    type Customer = { id: string; name: string; email: string; phone: string; address: string; city: string; country: string; postal: string; optIn: boolean; createdDays: number; orders: Array<{ total: number; at: string }>; note: string };
    const customers: Customer[] = [];
    const used = new Set<string>();
    for (let index = 0; index < kit.sizes.customers; index += 1) {
      let first = this.pick(FIRST);
      let last = this.pick(LAST);
      while (used.has(`${first} ${last}`)) {
        first = this.pick(FIRST);
        last = this.pick(LAST);
      }
      used.add(`${first} ${last}`);
      const [city, country, postal] = this.pick(kit.cities);
      customers.push({
        id: `customer-${pad(index + 1, 4)}`,
        name: `${first} ${last}`,
        email: this.customerEmail(first, last, index),
        phone: `+1 555 01${pad(this.int(0, 99), 2)}`,
        address: `${this.int(2, 240)} ${this.pick(STREETS)}`,
        city,
        country,
        postal,
        optIn: this.random() < 0.55,
        createdDays: this.int(20, 520),
        orders: [],
        note: index % 13 === 3 ? "Prefers deliveries left with the neighbour at number 12." : index % 17 === 5 ? "Wholesale enquiry passed to the trade team." : ""
      });
    }

    const statusFor = (age: number, index: number): { status: string; payment: string } => {
      if (index % 29 === 11) return { status: "refunded", payment: "refunded" };
      if (index % 31 === 17) return { status: "cancelled", payment: "failed" };
      if (index % 37 === 20) return { status: "shipped", payment: "partially_refunded" };
      if (age < 1) return { status: "pending", payment: index % 2 ? "awaiting" : "authorized" };
      if (age < 3) return { status: "paid", payment: "paid" };
      if (age < 8) return { status: "shipped", payment: "paid" };
      return { status: "fulfilled", payment: "paid" };
    };
    const discounts = shop.discounts;
    const usage = new Map<string, number>();
    const methods = ["card", "card", "card", "paypal", "apple_pay", "eft", "gift_card"];
    for (let index = 0; index < kit.sizes.orders; index += 1) {
      // Spread over about a year, busier recently; the newest few are today.
      const age = index < 4 ? index * 0.15 : Math.pow(index / kit.sizes.orders, 1.6) * 360 + this.random();
      const customer = index < customers.length * 0.6 ? customers[index % customers.length] : this.pick(customers);
      const lineCount = 1 + Math.floor(this.random() * this.random() * 4);
      const lines = new Map<string, { slug: string; sku: string; title: string; quantity: number; unitPrice: number; lineTotal: number; currency: string; image: string }>();
      for (let line = 0; line < lineCount; line += 1) {
        const product = this.pick(products);
        const existing = lines.get(product.slug);
        const quantity = this.random() < 0.8 ? 1 : 2;
        if (existing) {
          existing.quantity += quantity;
          existing.lineTotal = roundMoney(existing.quantity * existing.unitPrice);
        } else {
          lines.set(product.slug, { slug: product.slug, sku: product.sku, title: product.title, quantity, unitPrice: product.price, lineTotal: roundMoney(product.price * quantity), currency: "USD", image: product.image });
        }
      }
      const items = [...lines.values()];
      const subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
      const discount = index % 6 === 2 ? discounts[index % discounts.length] : undefined;
      const discountTotal = !discount ? 0 : discount.type === "percentage" ? roundMoney(subtotal * discount.amount / 100) : discount.type === "fixed_amount" ? Math.min(subtotal, discount.amount) : 0;
      const shippingTotal = discount?.type === "free_shipping" || subtotal >= shop.freeShippingOver ? 0 : shop.shipping;
      if (discount) usage.set(discount.code, (usage.get(discount.code) ?? 0) + 1);
      const total = roundMoney(subtotal - discountTotal + shippingTotal);
      const placedAt = ago(age);
      const { status, payment } = statusFor(age, index);
      const orderNumber = `${kit.orderPrefix}-${10_000 + kit.sizes.orders - index}`;
      customer.orders.push({ total: payment === "refunded" ? 0 : total, at: placedAt });
      this.add("orders", {
        id: `order-${orderNumber}`,
        createdAt: placedAt,
        modifiedAt: ago(Math.max(0, age - (status === "fulfilled" ? 4 : status === "shipped" ? 1 : 0))),
        values: {
          orderNumber,
          customerEmail: customer.email,
          customerName: customer.name,
          status,
          paymentStatus: payment,
          paymentMethod: methods[index % methods.length],
          itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
          items: JSON.stringify(items),
          subtotal,
          discountTotal,
          discountCode: discount?.code ?? "",
          taxTotal: 0,
          shippingTotal,
          total,
          currency: "USD",
          placedAt,
          shippingCity: customer.city,
          shippingCountry: customer.country,
          trackingNumber: status === "shipped" || status === "fulfilled" ? `1Z${pad(this.int(0, 99_999_999), 8)}` : "",
          notes: index % 19 === 7 ? "Gift: please leave the price off the packing slip." : index % 23 === 4 ? "Customer asked to combine with their previous order." : "",
          shippingName: customer.name,
          shippingAddress: `${customer.address}, ${customer.city}`,
          shippingPostalCode: customer.postal,
          customerPhone: customer.phone
        }
      });
    }

    for (const record of this.collections["discount-codes"] ?? []) {
      record.values.timesUsed = usage.get(String(record.values.code)) ?? 0;
    }

    for (const [index, customer] of customers.entries()) {
      const sorted = customer.orders.map((order) => order.at).sort();
      const createdAt = sorted[0] ?? ago(customer.createdDays);
      this.add("customers", {
        id: customer.id,
        createdAt,
        modifiedAt: sorted.at(-1) ?? createdAt,
        values: {
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          address: customer.address,
          city: customer.city,
          postalCode: customer.postal,
          country: customer.country,
          marketingOptIn: customer.optIn,
          totalOrders: customer.orders.length,
          lifetimeValue: roundMoney(customer.orders.reduce((sum, order) => sum + order.total, 0)),
          firstOrderAt: sorted[0] ?? "",
          lastOrderAt: sorted.at(-1) ?? "",
          notes: customer.note
        }
      });
      // Shop accounts: most customers sign in to check out; some were invited, a few are disabled.
      if (index % 5 === 3) continue;
      const invited = index % 9 === 4;
      const disabled = !invited && index % 14 === 6;
      this.identities.push({
        id: `acct-${this.kit.workspace}-${this.kit.site}-${pad(index + 1, 4)}`,
        email: customer.email,
        passwordHash: invited ? null : this.accountPasswordHash,
        customerId: customer.id,
        createdAt,
        disabledAt: disabled ? ago(this.int(1, 30)) : null,
        lastSignedInAt: invited ? null : sorted.at(-1) ?? ago(this.int(1, 60)),
        source: invited ? (index % 2 ? "invited" : "imported") : index % 3 === 0 ? "signed_up" : "checkout"
      });
    }
  }

  private buildReviews(products: Array<{ slug: string; title: string }>) {
    const customers = this.collections.customers ?? [];
    for (let index = 0; index < this.kit.sizes.reviews; index += 1) {
      const rating = index % 11 === 3 ? 2 : index % 17 === 8 ? 1 : index % 5 === 2 ? 3 : index % 3 === 1 ? 4 : 5;
      const [title, body] = REVIEW_COPY[rating][index % REVIEW_COPY[rating].length];
      const customer = customers[(index * 7) % customers.length];
      const [first, last] = String(customer.values.name).split(" ");
      const product = products[(index * 5) % products.length];
      const note = rating >= 4 && index % 4 === 0 ? ` ${this.kit.shop!.reviewNotes[index % this.kit.shop!.reviewNotes.length]}` : "";
      const submittedAt = this.clock.ago(Math.pow(index / this.kit.sizes.reviews, 1.4) * 300 + 0.2);
      this.add("product-reviews", {
        id: `review-${pad(index + 1, 4)}`,
        createdAt: submittedAt,
        values: { title, product: product.slug, customerName: `${first} ${last[0]}.`, customerEmail: String(customer.values.email), rating: String(rating), body: `${body}${note}`, verifiedPurchase: index % 6 !== 4, approved: index > 2 && index % 13 !== 9, source: index % 10 === 7 ? "manual" : "site", submittedAt }
      });
    }
  }

  private async buildStudio(studio: NonNullable<BrandKit["studio"]>) {
    const { kit } = this;
    const ago = this.clock.ago;
    const clientIds: string[] = [];
    for (const [index, [name, website]] of studio.clients.entries()) {
      const id = `client-${slugify(name)}`;
      clientIds.push(id);
      this.add("clients", { id, createdAt: ago(500 - index * 30), modifiedAt: ago(60 - index * 4), values: { name, website: serializeLinkValue({ type: "url", href: website }) } });
    }
    const serviceIds: string[] = [];
    for (const [index, [name, description]] of studio.services.entries()) {
      const id = `service-${slugify(name)}`;
      serviceIds.push(id);
      this.add("services", { id, createdAt: ago(500 - index), modifiedAt: ago(90 - index * 6), values: { name, description } });
    }
    const object = (id: string, values: Record<string, CmsRecordValue>) => JSON.stringify({ id, values });
    const story = (summary: string, index: number) => [
      `## The brief`,
      `${summary} ${studio.paragraphs[index % studio.paragraphs.length]}`,
      `## What we did`,
      studio.paragraphs[(index + 1) % studio.paragraphs.length],
      `- ${kit.prose.bullets[index % kit.prose.bullets.length]}\n- ${kit.prose.bullets[(index + 1) % kit.prose.bullets.length]}\n- ${kit.prose.bullets[(index + 2) % kit.prose.bullets.length]}`,
      `> ${kit.prose.quotes[index % kit.prose.quotes.length]}`,
      `The team reviewed **every page** before launch. [Visit the project](https://${kit.domain}/work).`
    ].join("\n\n");

    for (const [index, spec] of studio.caseStudies.entries()) {
      const slug = slugify(spec.title);
      const cover = await this.image("photo", `${slug} cover`, 1600, 1000, `${spec.title}: the finished project`);
      const brief = await this.pdf(`${slug} project sheet`, spec.title, [spec.summary, `Duration: ${spec.weeks} weeks`, `Client: ${studio.clients[spec.client][0]}`]);
      const portrait = await this.image("portrait", `${slug} client portrait`, 400, 400, "Client portrait");
      const [person, role] = [`${this.pick(FIRST)} ${this.pick(LAST)}`, index % 2 ? "Operations lead" : "Founder"];
      const values: Record<string, CmsRecordValue> = {
        title: spec.title,
        slug,
        story: story(spec.summary, index),
        client: clientIds[spec.client],
        services: JSON.stringify(spec.services.map((service) => serviceIds[service])),
        cover: serializeImageValue(cover),
        films: index % 2 === 0 ? JSON.stringify([serializeVideoValue({ src: this.video.src, fileName: `${slug}-film.mp4`, contentType: this.video.contentType, size: this.video.size })]) : "[]",
        downloads: JSON.stringify([serializeFileValue(brief)]),
        launchedAt: ago(30 + index * 45),
        duration: spec.weeks,
        featured: index < 2,
        sector: spec.sector,
        website: serializeLinkValue({ type: "url", href: `https://${slug}.${kit.domain}` }),
        testimonial: object(`${slug}-testimonial`, { name: person, role: `${role}, ${studio.clients[spec.client][0]}`, portrait: serializeImageValue(portrait), quote: kit.prose.quotes[(index + 2) % kit.prose.quotes.length], company: studio.clients[spec.client][1], featured: index === 0 }),
        results: JSON.stringify(spec.results.map(([label, value, detail], resultIndex) => object(`${slug}-result-${resultIndex + 1}`, { label, value, detail })))
      };
      const { status, live } = contentStatus(index, studio.caseStudies.length);
      this.add("case-studies", { id: `case-study-${slug}`, status, live: live ? values : null, createdAt: ago(40 + index * 45), modifiedAt: ago(status === "published" ? 20 + index : 1, index), values });
    }

    for (const [index, spec] of studio.examples.entries()) {
      const slug = slugify(spec.title);
      const full = index === 0;
      const cover = await this.image("photo", `${slug} example cover`, 2400, 1600, `${spec.title}: cover`);
      const gallery = full ? await Promise.all([1, 2, 3, 4].map((shot) => this.image("photo", `${slug} gallery ${shot}`, 1600, 1200, `${spec.title}, view ${shot}`))) : [];
      const pressKit = full ? await this.pdf(`${slug} press kit`, `${spec.title}: press kit`, [spec.summary, "Contact the studio for high-resolution images."]) : null;
      const logoUrl = full ? (await this.uploads.write("cms-assets", `${this.folder}/${slug}-logo.svg`, () => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="40" fill="${kit.palette[1]}"/><circle cx="128" cy="128" r="64" fill="${kit.palette[2]}"/></svg>\n`)).url : "";
      if (logoUrl) this.registerAsset(logoUrl, `${slug}-logo.svg`, "image/svg+xml", 180, { width: 256, height: 256, alt: `${spec.title} logo` });
      const client = studio.clients[spec.client];
      const values: Record<string, CmsRecordValue> = {
        title: spec.title,
        slug,
        summary: spec.summary,
        body: story(spec.summary, index),
        tags: spec.tags,
        format: spec.format,
        duration: spec.weeks,
        publishedAt: ago(10 + index * 21),
        featured: full,
        importedFrom: full ? "Webflow · imported 3 weeks ago" : "",
        client: clientIds[spec.client],
        services: JSON.stringify(spec.services.map((service) => serviceIds[service])),
        website: full ? serializeLinkValue({ type: "url", href: client[1] }) : "",
        callToAction: full ? JSON.stringify({ type: "page", href: "/contact", destinationId: "contact" }) : "",
        coverImage: serializeImageValue(cover),
        gallery: serializeImageGallery(gallery),
        launchFilm: serializeVideoValue({ src: this.video.src, fileName: `${slug}-launch.mp4`, contentType: this.video.contentType, size: this.video.size }),
        pressKit: pressKit ? serializeFileValue(pressKit) : "",
        logo: logoUrl,
        testimonial: full ? object(`${slug}-testimonial`, { name: `${this.pick(FIRST)} ${this.pick(LAST)}`, role: `Founder, ${client[0]}`, quote: kit.prose.quotes[1 % kit.prose.quotes.length], rating: 5, featured: true, profile: serializeLinkValue({ type: "url", href: client[1] }) }) : "",
        results: full ? JSON.stringify([object(`${slug}-result-1`, { label: "Online enquiries", value: 41, context: "First two months after launch, against the same months last year", verified: true }), object(`${slug}-result-2`, { label: "Time to update a page", value: -60, context: "Measured by the client's team before and after handover", verified: false })]) : "[]",
        schemaMarkup: full ? JSON.stringify({ "@context": "https://schema.org", "@type": "CreativeWork", name: spec.title, author: kit.name }, null, 2) : ""
      };
      const { status, live } = contentStatus(index, studio.examples.length);
      this.add("composer-examples", { id: `example-${slug}`, status, live: live ? values : null, createdAt: ago(14 + index * 21), modifiedAt: ago(status === "published" ? 12 + index * 20 : 0, 3 + index), values });
    }
  }

  private async buildSubmissions() {
    const { kit } = this;
    const forms = kit.forms;
    for (let index = 0; index < kit.sizes.submissions; index += 1) {
      const form = forms[index % forms.length];
      const first = this.pick(FIRST);
      const last = this.pick(LAST);
      const age = Math.pow(index / kit.sizes.submissions, 1.5) * 120 + this.random() * 0.5;
      const at = this.clock.ago(age);
      const company = form === "inquiry" ? `${this.pick(LAST)} ${this.pick(["& Co.", "Studio", "Partners", "Collective", "Trading"])}` : "";
      const attachment = form === "inquiry" && index % 4 === 0 ? (await this.pdf(`brief from ${first} ${last}`, `Project brief: ${company}`, [this.pick(kit.messages.inquiry), "Budget and timings to be confirmed."], age)).src : "";
      const id = `submission-${pad(index + 1, 4)}`;
      this.add("form-submissions", {
        id,
        createdAt: at,
        values: {
          submittedBy: `${first} ${last}`,
          email: this.customerEmail(first, last, index),
          message: form === "newsletter" ? "" : this.pick(form === "contact" ? kit.messages.contact : kit.messages.inquiry),
          form,
          company,
          phone: form === "newsletter" || index % 3 === 0 ? "" : `+1 555 01${pad(this.int(0, 99), 2)}`,
          score: form === "newsletter" ? 10 : form === "contact" ? this.int(15, 60) : this.int(45, 98),
          consent: form === "newsletter" ? true : index % 4 !== 1,
          attachment,
          submittedAt: at,
          submissionId: id
        }
      });
    }
  }

  private async buildPages() {
    const { kit } = this;
    for (const [index, [name, pagePath, metaTitle, metaDescription]] of kit.pages.entries()) {
      const slug = pagePath === "/" ? "home" : slugify(pagePath);
      const withOg = index % 4 !== 3;
      const ogImage = withOg ? await this.image("photo", `og ${slug}`, 1200, 630, `${name}: social preview`) : null;
      const values: Record<string, CmsRecordValue> = {
        pageName: name,
        pagePath,
        metaTitle,
        metaDescription,
        canonicalUrl: index % 3 === 0 ? `https://${kit.domain}${pagePath === "/" ? "" : pagePath}` : "",
        ogTitle: index % 2 === 0 ? metaTitle : "",
        ogDescription: index % 2 === 0 ? metaDescription : "",
        ogImage: ogImage ? serializeImageValue({ ...ogImage, alt: undefined }) : "",
        searchTitle: index === 0 ? `${kit.name}: ${metaTitle}` : "",
        searchDescription: index === 0 ? metaDescription : "",
        searchImage: "",
        schemaMarkup: index === 0 ? JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: metaTitle, url: `https://${kit.domain}${pagePath}` }, null, 2) : ""
      };
      const { status, live } = contentStatus(index, kit.pages.length);
      const previous = { ...values, metaDescription: metaDescription.split(". ")[0].replace(/\.?$/, ".") };
      this.add("page-settings", { id: `page-settings-${slug}`, status, live: live ? previous : null, createdAt: this.clock.ago(300 - index), modifiedAt: this.clock.ago(status === "published" ? 25 + index : 0, index + 1), values });
    }
  }

  private async buildRedirects() {
    const { kit } = this;
    const evidence = await this.csv("redirect audit", [["from", "to", "hits last 30 days"], ...kit.redirects.map(([from, to], index) => [`/${from}`, to, 40 + index * 17])], 45);
    for (const [index, [from, to, code, notes]] of kit.redirects.entries()) {
      const id = `redirect-${pad(index + 1, 3)}`;
      this.add("redirect-rules", {
        id,
        createdAt: this.clock.ago(200 - index * 9),
        modifiedAt: this.clock.ago(30 - index),
        values: { sourcePath: from, targetUrl: to, notes, statusCode: code, hits: index % 5 === 4 ? 0 : this.int(12, 4_800), evidence: index === 0 ? evidence : "", lastHitAt: index % 5 === 4 ? "" : this.clock.ago(this.random() * 6), ruleId: id }
      });
    }
  }

  private async buildSettings() {
    const { kit } = this;
    const og = await this.image("photo", "og default", 1200, 630, `${kit.name} social preview`);
    const initials = kit.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
    const favicon = await this.uploads.write("cms-assets", `${this.folder}/favicon.svg`, () => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${kit.palette[0]}"/><text x="256" y="330" text-anchor="middle" font-family="Georgia, serif" font-size="230" font-weight="700" fill="#fff">${initials}</text></svg>\n`);
    this.registerAsset(favicon.url, "favicon.svg", "image/svg+xml", favicon.size, { width: 512, height: 512, alt: `${kit.name} icon` });
    const values: Record<string, CmsRecordValue> = {
      siteName: kit.name,
      titleTemplate: `%s · ${kit.name}`,
      defaultMetaDescription: kit.description,
      defaultOgImage: serializeImageValue({ ...og, alt: undefined }),
      favicon: serializeImageValue({ src: favicon.url, fileName: "favicon.svg", size: favicon.size, width: 512, height: 512 }),
      analyticsProvider: kit.analytics.provider,
      analyticsId: kit.analytics.id,
      analyticsConsent: kit.analytics.consent,
      twitterHandle: kit.twitter,
      locale: kit.locale,
      allowIndexing: true,
      schemaMarkup: JSON.stringify([{ "@context": "https://schema.org", "@type": "Organization", name: kit.name, url: `https://${kit.domain}`, email: `hello@${kit.domain}` }, { "@context": "https://schema.org", "@type": "WebSite", name: kit.name, url: `https://${kit.domain}` }], null, 2)
    };
    const live = kit.settingsStatus === "published" ? values : { ...values, defaultMetaDescription: kit.description.split(". ")[0].replace(/\.?$/, "."), twitterHandle: "" };
    this.add("site-settings", { id: "site-settings-main", status: kit.settingsStatus, live, createdAt: this.clock.ago(420), modifiedAt: this.clock.ago(kit.settingsStatus === "published" ? 12 : 0, 2), values });
  }
}
