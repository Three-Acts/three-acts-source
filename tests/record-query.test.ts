import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CmsCollectionSummary, CmsRecord, PublishStatus } from "../src/cms/types.ts";
import { defaultRecordQuery, queryRecords } from "../src/lib/record-query.ts";

const collection: CmsCollectionSummary = {
  id: "articles",
  label: "Articles",
  tableName: "articles",
  fields: [],
  listColumns: [],
  titleField: "title",
  count: 0,
  queuedCount: 0
};

function record(id: string, title: string, publishStatus: PublishStatus, modifiedAt: string, values: CmsRecord["values"] = {}): CmsRecord {
  return { id, values: { title, ...values }, publishStatus, createdAt: modifiedAt, modifiedAt };
}

const records = [
  record("one", "Guide 10", "published", "2026-10-01T10:00:00Z", { author: "amara-stone", featured: true }),
  record("two", "Guide 2", "draft", "2026-10-03T10:00:00Z", { author: "leo-marais", featured: true }),
  record("three", "Coffee origins", "queued_to_publish", "2026-10-02T10:00:00Z", { author: "amara-stone", featured: false }),
  record("four", "", "not_published", "2026-10-04T10:00:00Z")
];

describe("record view query", () => {
  it("combines search and lifecycle status while retaining field search", () => {
    const found = queryRecords(collection, records, { ...defaultRecordQuery, search: "  AMARA-STONE  ", status: "published" });
    assert.deepEqual(found.map((item) => item.id), ["one"]);
    assert.deepEqual(queryRecords(collection, records, { ...defaultRecordQuery, search: "amara", status: "draft" }), []);
  });

  it("does not treat boolean values or separate fields as a searchable string", () => {
    assert.equal(queryRecords(collection, records, { ...defaultRecordQuery, search: "true" }).length, 0);
    assert.equal(queryRecords(collection, records, { ...defaultRecordQuery, search: "10 amara" }).length, 0);
    assert.equal(queryRecords(collection, records, { ...defaultRecordQuery, search: "does-not-exist" }).length, 0);
  });

  it("sorts names naturally and timestamps newest first without mutating inputs", () => {
    const original = JSON.stringify(records);
    assert.deepEqual(queryRecords(collection, records, defaultRecordQuery).map((item) => item.id), ["four", "two", "three", "one"]);
    assert.deepEqual(queryRecords(collection, records, { ...defaultRecordQuery, sort: "name-asc" }).map((item) => item.id), ["three", "two", "one", "four"]);
    assert.deepEqual(queryRecords(collection, records, { ...defaultRecordQuery, sort: "name-desc" }).map((item) => item.id), ["four", "one", "two", "three"]);
    assert.equal(JSON.stringify(records), original);
  });

  it("retains source order for equal names/dates and places invalid dates last", () => {
    const tied = [
      record("a", "Same", "draft", "2026-10-01T00:00:00Z"),
      record("b", "same", "draft", "2026-10-01T00:00:00Z"),
      record("c", "Other", "draft", "not-a-date")
    ];
    assert.deepEqual(queryRecords(collection, tied, defaultRecordQuery).map((item) => item.id), ["a", "b", "c"]);
    assert.deepEqual(queryRecords(collection, tied, { ...defaultRecordQuery, sort: "name-desc" }).map((item) => item.id), ["a", "b", "c"]);
  });

  it("supports created-date sorting independently of modified dates", () => {
    const input = [
      { ...records[0]!, createdAt: "2026-10-05T00:00:00Z" },
      { ...records[1]!, createdAt: "2026-10-01T00:00:00Z" }
    ];
    assert.deepEqual(queryRecords(collection, input, { ...defaultRecordQuery, sort: "created-desc" }).map((item) => item.id), ["one", "two"]);
  });
});

it("search matches a reference by the name the table shows (F7)", () => {
  const collection = {
    id: "articles",
    label: "Articles",
    titleField: "title",
    fields: [
      { key: "title", label: "Title", type: "text" },
      { key: "author", label: "Author", type: "text", reference: { collectionId: "authors", valueField: "slug" } }
    ],
    listColumns: [],
    count: 2,
    queuedCount: 0
  } as never;
  const records = [
    { id: "a", publishStatus: "published", createdAt: "", modifiedAt: "", values: { title: "Brewing", author: "maya-rosenberg" } },
    { id: "b", publishStatus: "published", createdAt: "", modifiedAt: "", values: { title: "Grinding", author: "sam-lee" } }
  ] as never;
  const names: Record<string, string> = { "maya-rosenberg": "Maya Rosenberg", "sam-lee": "Sam Lee" };
  const query = { search: "Maya Rosenberg", status: "all" as const, sort: "modified-desc" as const };
  assert.deepEqual(queryRecords(collection, records, query).map((record: { id: string }) => record.id), [], "without labels the slug does not match the name");
  const found = queryRecords(collection, records, query, (_field, value) => names[String(value)] ?? null);
  assert.deepEqual(found.map((record: { id: string }) => record.id), ["a"]);
});
