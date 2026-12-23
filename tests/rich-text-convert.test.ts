import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSchema, type JSONContent } from "@tiptap/core";
import { seedCollections } from "@three-acts/authoring/cms/seed";
import { parseArticleBody, serializeArticleBody } from "@three-acts/sdk/content";
import { blocksToDoc, bodyToDoc, canonicalBody, docToBlocks, docToBody, nodeToBody } from "../src/components/rich-text/convert";
import { bodyExtensions } from "../src/components/rich-text/extensions";

const schema = getSchema(bodyExtensions());

/** Builds the document the way the editor does, so invalid JSON fails here rather than in the browser. */
function throughSchema(doc: JSONContent): JSONContent {
  const node = schema.nodeFromJSON(doc);
  node.check();
  return node.toJSON() as JSONContent;
}

const seedBodies = (["articles:body", "faqs:answer", "products:description"] as const).flatMap((key) => {
  const [collection, field] = key.split(":");
  return (seedCollections as Record<string, Array<{ values: Record<string, unknown> }>>)[collection].map((record) => String(record.values[field] ?? ""));
});

const FORMATTED = [
  "## Brewing guide",
  "",
  "Start with **fresh beans** and *weigh* them — `18 g` in, see https://example.com/guide and /shop/grinder.",
  "A hard break follows\nthis line.",
  "",
  "### Steps",
  "",
  "1. Grind **medium-fine**",
  "2. Bloom for *30 s*",
  "",
  "- [Kettle](/shop/kettle)",
  "- ***Both*** and `code` with **[a bold link](https://example.com)**",
  "",
  "> Coffee is a *language*.\n> Second line\n>\n> A second paragraph",
  "",
  "Literal \\*stars\\*, queued_to_publish, ## and <script>alert(1)</script>.\n\\## not a heading"
].join("\n");

describe("rich text converter", () => {
  it("is valid against the editor schema", () => {
    assert.deepEqual(Object.keys(schema.nodes).sort(), ["blockquote", "bulletList", "doc", "hardBreak", "heading", "listItem", "orderedList", "paragraph", "text"]);
    assert.deepEqual(Object.keys(schema.marks).sort(), ["bold", "code", "italic", "link"]);
    throughSchema(bodyToDoc(FORMATTED));
  });

  it("round-trips a formatted body exactly, including hard breaks", () => {
    assert.equal(docToBody(bodyToDoc(FORMATTED)), FORMATTED);
    assert.equal(docToBody(throughSchema(bodyToDoc(FORMATTED))), FORMATTED);
    const withBreak = bodyToDoc("one\ntwo");
    assert.deepEqual(withBreak.content?.[0], { type: "paragraph", content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "two" }] });
    assert.equal(docToBody(withBreak), "one\ntwo");
  });

  it("round-trips every seeded rich-text value: body → doc → body is the canonical body, doc → body → doc is the same doc", () => {
    assert.ok(seedBodies.length > 100);
    for (const body of seedBodies) {
      const doc = bodyToDoc(body);
      const stored = docToBody(doc);
      assert.equal(stored, canonicalBody(body));
      assert.deepEqual(bodyToDoc(stored), doc);
      assert.equal(docToBody(throughSchema(doc)), stored);
    }
  });

  it("maps every block and mark one to one", () => {
    assert.deepEqual(bodyToDoc("## A\n\n### B\n\n- c\n\n1. d\n\n> e\n>\n> f\n\n**g** *h* `i` [j](/shop/k)"), {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "A" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "B" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "c" }] }] }] },
        { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "d" }] }] }] },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "e" }] }, { type: "paragraph", content: [{ type: "text", text: "f" }] }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "g", marks: [{ type: "bold" }] },
            { type: "text", text: " " },
            { type: "text", text: "h", marks: [{ type: "italic" }] },
            { type: "text", text: " " },
            { type: "text", text: "i", marks: [{ type: "code" }] },
            { type: "text", text: " " },
            { type: "text", text: "j", marks: [{ type: "link", attrs: { href: "/shop/k" } }] }
          ]
        }
      ]
    });
    assert.deepEqual(bodyToDoc(""), { type: "doc", content: [{ type: "paragraph" }] });
    assert.equal(docToBody({ type: "doc", content: [{ type: "paragraph" }] }), "");
  });

  it("serializes what the editor produces: empty paragraphs vanish, unsafe links become text, nested lists flatten", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "bold ", marks: [{ type: "bold" }] }, { type: "text", text: "then " }, { type: "text", text: "click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Top" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }] }] }] }] },
        { type: "paragraph" }
      ]
    };
    assert.equal(docToBody(doc), "**bold** then click\n\n## Top\n\n- a\n- b");
  });

  it("keeps the doc stable for canonical bodies built from random documents", () => {
    let seed = 42;
    const next = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const texts = ["word", "two words", " ", "*", "`", "[x]", "_id_", "https://a.b", "/shop/c", "\\", "## h", "- l", "1. n", "> q"];
    const markSets = [[], [{ type: "bold" }], [{ type: "italic" }], [{ type: "code" }], [{ type: "bold" }, { type: "italic" }], [{ type: "link", attrs: { href: "/shop/c" } }], [{ type: "code" }, { type: "link", attrs: { href: "https://a.b" } }]];
    for (let index = 0; index < 1500; index += 1) {
      const inline = (): JSONContent[] => Array.from({ length: 1 + Math.floor(next() * 5) }, () => (next() < 0.1 ? { type: "hardBreak" } : { type: "text", text: texts[Math.floor(next() * texts.length)], marks: markSets[Math.floor(next() * markSets.length)] }));
      const doc: JSONContent = {
        type: "doc",
        content: [
          { type: "paragraph", content: inline() },
          { type: next() < 0.5 ? "bulletList" : "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: inline() }] }] },
          { type: "blockquote", content: [{ type: "paragraph", content: inline() }] },
          { type: "heading", attrs: { level: next() < 0.5 ? 2 : 3 }, content: inline() }
        ]
      };
      const stored = docToBody(throughSchema(doc));
      const canonicalDoc = bodyToDoc(stored);
      assert.equal(docToBody(canonicalDoc), stored, JSON.stringify(doc));
      assert.deepEqual(bodyToDoc(docToBody(throughSchema(canonicalDoc))), canonicalDoc);
      assert.deepEqual(parseArticleBody(stored), docToBlocks(canonicalDoc).length ? parseArticleBody(serializeArticleBody(docToBlocks(canonicalDoc))) : []);
    }
  });

  it("emits an empty paragraph for an empty body so the editor has somewhere to type", () => {
    assert.deepEqual(blocksToDoc([]), { type: "doc", content: [{ type: "paragraph" }] });
  });
});

describe("Markdown saved before the markdown field type was removed", () => {
  // Case studies' story used to be a Markdown field. Its stored text is now read
  // as rich text: constructs outside the rich-text subset (an h1, a table, a
  // task list) show as plain paragraphs, so every word stays visible and editable.
  const legacy = "# A welcome before arrival\n\n| Room | Access |\n| --- | --- |\n| Garden | Step-free |\n\n- [x] Booking link\n\n~~old~~ **new** copy.";

  it("keeps every word of the stored text in the editor document", () => {
    const doc = throughSchema(bodyToDoc(legacy));
    const text = JSON.stringify(doc);
    for (const word of ["# A welcome before arrival", "Room", "Step-free", "[x] Booking link", "~~old~~", "new", "copy."]) {
      assert.ok(text.includes(word), `${word} is in the document`);
    }
  });

  it("round-trips the text without dropping anything when an editor saves", () => {
    const saved = docToBody(throughSchema(bodyToDoc(legacy)));
    const words = (value: string) => value.replace(/[\\*#|~[\]-]/g, " ").split(/\s+/).filter(Boolean);
    assert.deepEqual(words(saved), words(legacy));
  });
});

describe("numbered lists that don't start at 1", () => {
  it("keeps the number as text, since the format renumbers every list from 1", () => {
    for (const body of ["2024. The year we moved.", "5. fifth\n6. sixth", "Intro\n2024. text"]) {
      const doc = bodyToDoc(body);
      assert.ok(!JSON.stringify(doc).includes("orderedList"), body);
      assert.deepEqual(bodyToDoc(docToBody(doc)), doc);
      assert.match(docToBody(doc), /\\\. /);
    }
  });

  it("still reads lists from 1, including ones spaced out with blank lines", () => {
    assert.equal(canonicalBody("1. a\n1. b"), "1. a\n2. b");
    assert.equal(canonicalBody("1. a\n\n2. b\n\n3. c"), "1. a\n2. b\n3. c");
    assert.equal(canonicalBody("1. a\n\ntext\n\n1. b"), "1. a\n\ntext\n\n1. b");
  });
});

describe("stored numbered steps", () => {
  const lists = (body: string) => bodyToDoc(body).content?.map((node) => node.type);

  it("stay lists when details sit between them and the numbers carry on", () => {
    const steps = "1. Mix\n   Use a clean bucket.\n2. Apply\n   - Two coats\n3. Dry\n\nWait.\n\n4. Done";
    assert.deepEqual(lists(steps), ["orderedList", "paragraph", "orderedList", "bulletList", "orderedList", "paragraph", "orderedList"]);
  });

  it("become text only when the numbers never had a 1", () => {
    assert.deepEqual(lists("1. a\n\nx\n\n5. five\n6. six"), ["orderedList", "paragraph", "paragraph"]);
  });
});

describe("serialising while typing (SUQ-15)", () => {
  const body = "## Title\n\nOne **bold**\nline.\n\n- a\n- b\n\n1. c\n\n> quote\n>\n> more\n\n\\- not a list";

  it("writes the same body as a whole-document serialisation, empty blocks included", () => {
    const schema = getSchema(bodyExtensions());
    const json = bodyToDoc(body);
    json.content!.splice(1, 0, { type: "paragraph" });
    json.content!.push({ type: "paragraph" });
    const doc = schema.nodeFromJSON(json);
    assert.equal(nodeToBody(doc), docToBody(doc.toJSON()));
    assert.equal(nodeToBody(schema.nodeFromJSON(bodyToDoc(""))), "");
  });

  it("serialises only the block that changed", () => {
    const schema = getSchema(bodyExtensions());
    const doc = schema.nodeFromJSON(bodyToDoc(body));
    nodeToBody(doc);
    let read = 0;
    const blocks = doc.content.content.map((block) => {
      const toJSON = block.toJSON.bind(block);
      block.toJSON = () => { read++; return toJSON(); };
      return block;
    });
    const edited = schema.node("doc", null, [...blocks.slice(1), schema.node("paragraph", null, [schema.text("new")])]);
    assert.equal(nodeToBody(edited), docToBody(edited.toJSON()));
    // Each unchanged block is read once, by the whole-document comparison only.
    assert.equal(read, blocks.length - 1);
  });
});

describe("the two serialisers", () => {
  it("agree on every mix of blocks, numbered steps included", () => {
    const pieces = ["1. Mix\n   Use a clean bucket.", "2. Apply\n   - Two coats", "5. five\n6. six", "3\\. Text", "- a\n- b", "Wait.", "> 4. quoted", "## 2. Heading", "2024. The year", "```\n1. code\n```", "1. c\n2. d"];
    let seed = 7;
    const next = (limit: number) => (seed = (seed * 16807) % 2147483647) % limit;
    for (let round = 0; round < Number(process.env.ROUNDS ?? 400); round += 1) {
      const body = Array.from({ length: 1 + next(7) }, () => pieces[next(pieces.length)] + (next(4) ? "\n" : "")).join("\n");
      const doc = schema.nodeFromJSON(bodyToDoc(body));
      const written = nodeToBody(doc);
      assert.equal(written, docToBody(doc.toJSON()), JSON.stringify(body));
      assert.equal(nodeToBody(schema.nodeFromJSON(bodyToDoc(written))), written, `a second save changed ${JSON.stringify(body)}`);
    }
  });
});
