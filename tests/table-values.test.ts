import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectionRegistry } from "@three-acts/authoring/cms";
import { formatCellMoney, formatCellNumber, selectOptionLabel, sitePath, tableColumns } from "../src/lib/table-values.ts";
import { paymentRow } from "../src/components/finance/payment-row.tsx";
import { assetObjectName } from "../src/components/atoms/file-utils.ts";
import { registrySiteOrigin } from "../src/components/settings/page-settings/seo.ts";

const byId = (id: string) => collectionRegistry.find((collection) => collection.id === id)!;

describe("record table values", () => {
  it("formats money with the record's currency", () => {
    assert.equal(formatCellMoney(1878.3, "USD"), "$1,878.30");
    assert.equal(formatCellMoney("349", "usd"), "$349.00");
    assert.equal(formatCellMoney(49, "EUR"), "€49.00");
    assert.match(formatCellMoney(1200, "ZAR"), /^ZAR\s1,200\.00$/);
  });

  it("keeps two decimals and no symbol when the currency is missing or unknown", () => {
    assert.equal(formatCellMoney(1546, undefined), "1,546.00");
    assert.equal(formatCellMoney(1546, "dollars"), "1,546.00");
  });

  it("shows unparseable values as stored rather than hiding them", () => {
    assert.equal(formatCellMoney("n/a", "USD"), "n/a");
    assert.equal(formatCellMoney("", "USD"), "");
    assert.equal(formatCellNumber("lots"), "lots");
    assert.equal(formatCellNumber(null), "");
  });

  it("groups digits in number columns", () => {
    assert.equal(formatCellNumber(1546), "1,546");
    assert.equal(formatCellNumber("12000"), "12,000");
  });

  it("shows a select field's option label, not its stored value", () => {
    const availability = byId("products").fields.find((field) => field.key === "availability");
    assert.equal(selectOptionLabel(availability, "low_stock"), "Low stock");
    assert.equal(selectOptionLabel(availability, "legacy_value"), "legacy_value");
    const sku = byId("products").fields.find((field) => field.key === "sku");
    assert.equal(selectOptionLabel(sku, "TA-1"), "TA-1");
  });
});

describe("path cells", () => {
  it("show stored paths with their leading slash, leaving URLs and empty values alone", () => {
    assert.equal(sitePath("old-page"), "/old-page");
    assert.equal(sitePath("/already"), "/already");
    assert.equal(sitePath("https://cdn.example.org/a.pdf"), "https://cdn.example.org/a.pdf");
    assert.equal(sitePath(""), "");
  });

  it("are used for redirect sources, and the redirect code column fits its label", () => {
    const redirects = byId("redirect-rules").listColumns;
    assert.equal(redirects.find((column) => column.key === "sourcePath")?.valueType, "path");
    assert.ok(Number.parseInt(redirects.find((column) => column.key === "statusCode")?.width ?? "0", 10) >= 140);
  });
});

describe("registry list columns", () => {
  it("formats the products price and the orders total as money in the record's currency", () => {
    const price = byId("products").listColumns.find((column) => column.key === "price");
    const total = byId("orders").listColumns.find((column) => column.key === "total");
    assert.deepEqual([price?.valueType, price?.currencyField], ["currency", "currency"]);
    assert.deepEqual([total?.valueType, total?.currencyField], ["currency", "currency"]);
  });

  it("shows a payment without an order in the same columns as the orders", () => {
    const columns = tableColumns(byId("orders")).map(({ key }) => key);
    assert.deepEqual(columns, ["orderNumber", "customerEmail", "status", "paymentStatus", "total"]);
    const { cells, title } = paymentRow({
      id: "a", provider: "stripe", reference: null, status: "pending", createdAt: "2026-08-31T06:12:00.000Z", overdue: true, checks: 1, nextCheck: null, issue: null
    });
    assert.deepEqual(Object.keys(cells).sort(), [...columns].sort());
    assert.deepEqual([cells.orderNumber, cells.customerEmail, cells.status, cells.total, title], ["Not placed yet", "—", "—", "—", "Not placed yet"]);
  });

  it("points every currency column at a real field and every badge tone at a real option", () => {
    for (const collection of collectionRegistry) {
      const fields = new Map(collection.fields.map((field) => [field.key, field]));
      for (const column of collection.listColumns) {
        if (column.currencyField) assert.ok(fields.has(column.currencyField), `${collection.id}.${column.key} currencyField`);
        if (column.valueType === "badge") {
          const field = fields.get(column.key);
          assert.equal(field?.type, "select", `${collection.id}.${column.key} badge needs a select field`);
          const values = new Set(field?.type === "select" ? field.options.map((option) => option.value) : []);
          for (const value of Object.keys(column.tones ?? {})) assert.ok(values.has(value), `${collection.id}.${column.key} tone for unknown option ${value}`);
        }
      }
    }
  });
});

describe("media card actions", () => {
  it("name their object from the field label and file noun", () => {
    assert.equal(assetObjectName("Cover image", "image"), "cover image");
    assert.equal(assetObjectName("Spec sheet", "file"), "spec sheet file");
    assert.equal(assetObjectName("Product video", "video"), "product video");
    assert.equal(assetObjectName("SEO image", "image"), "SEO image");
    assert.equal(assetObjectName(undefined, "file"), "file");
  });
});

describe("page URL previews", () => {
  it("use the host the registry's slug previews use", () => {
    assert.equal(registrySiteOrigin(collectionRegistry), "https://threeacts.dev");
    assert.equal(registrySiteOrigin([{ fields: [{ key: "slug", label: "Slug", type: "slug", urlPrefix: "https://example.org/blog/" }] }]), "https://example.org");
    assert.equal(registrySiteOrigin([{ fields: [] }]), "");
  });
});
