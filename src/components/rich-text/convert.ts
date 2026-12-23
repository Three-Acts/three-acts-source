import type { JSONContent } from "@tiptap/core";
import {
  buildInline,
  flattenInline,
  isSafeHref,
  parseArticleBody,
  serializeArticleBody,
  type ArticleBodyBlock,
  type ArticleInline,
  type ArticleMarks,
  type ArticleTextRun
} from "@three-acts/sdk/content";

/*
 * Exact conversion between the stored body format (`@three-acts/sdk/content`)
 * and the editor's ProseMirror JSON, both through the shared AST. There is
 * no Markdown library in between: the editor schema is restricted to the
 * same nodes and marks the format has, so the mapping is one to one.
 *
 *   body ── parseArticleBody ──▶ AST ── blocksToDoc ──▶ editor JSON
 *   body ◀─ serializeArticleBody ── AST ◀── docToBlocks ── editor JSON
 */

type JSONMark = NonNullable<JSONContent["marks"]>[number];

function marksToJSON(marks: ArticleMarks): JSONMark[] {
  const result: JSONMark[] = [];
  if (marks.href !== undefined) result.push({ type: "link", attrs: { href: marks.href } });
  if (marks.strong) result.push({ type: "bold" });
  if (marks.em) result.push({ type: "italic" });
  if (marks.code) result.push({ type: "code" });
  return result;
}

function sameJSONMarks(a: JSONMark[] | undefined, b: JSONMark[] | undefined): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

function inlineToJSON(nodes: readonly ArticleInline[]): JSONContent[] {
  const content: JSONContent[] = [];

  for (const run of flattenInline(nodes)) {
    if (run.type === "br") {
      content.push({ type: "hardBreak" });
      continue;
    }
    if (!run.text) continue;
    const marks = marksToJSON(run.marks);
    const last = content[content.length - 1];
    if (last?.type === "text" && sameJSONMarks(last.marks, marks.length ? marks : undefined)) {
      last.text = `${last.text ?? ""}${run.text}`;
    } else {
      content.push(marks.length ? { type: "text", text: run.text, marks } : { type: "text", text: run.text });
    }
  }

  return content;
}

function textblock(type: string, inline: readonly ArticleInline[], attrs?: Record<string, unknown>): JSONContent {
  const content = inlineToJSON(inline);
  return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) };
}

export function blocksToDoc(blocks: readonly ArticleBodyBlock[]): JSONContent {
  const content = blocks.map((block): JSONContent => {
    switch (block.type) {
      case "h2":
      case "h3":
        return textblock("heading", block.children, { level: block.type === "h2" ? 2 : 3 });
      case "ul":
      case "ol":
        return {
          type: block.type === "ul" ? "bulletList" : "orderedList",
          content: block.items.map((item) => ({ type: "listItem", content: [textblock("paragraph", item)] }))
        };
      case "quote":
        return { type: "blockquote", content: block.paragraphs.map((paragraph) => textblock("paragraph", paragraph)) };
      case "p":
        return textblock("paragraph", block.children);
    }
  });

  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

function marksFromJSON(marks: JSONContent["marks"]): ArticleMarks {
  const result: ArticleMarks = {};
  for (const mark of marks ?? []) {
    if (mark.type === "bold") result.strong = true;
    else if (mark.type === "italic") result.em = true;
    else if (mark.type === "code") result.code = true;
    else if (mark.type === "link") {
      const href = mark.attrs?.href;
      // An unsafe link renders as its text, as it would on the site.
      if (typeof href === "string" && isSafeHref(href)) result.href = href;
    }
  }
  return result;
}

function inlineFromJSON(nodes: readonly JSONContent[] | undefined): ArticleInline[] {
  const runs: ArticleTextRun[] = [];
  const walk = (items: readonly JSONContent[] | undefined) => {
    for (const node of items ?? []) {
      if (node.type === "text") runs.push({ type: "text", text: node.text ?? "", marks: marksFromJSON(node.marks) });
      else if (node.type === "hardBreak") runs.push({ type: "br" });
      else walk(node.content);
    }
  };
  walk(nodes);
  return buildInline(runs);
}

/** Every textblock under `node`, in order — nested lists and quote content flatten to paragraphs. */
function textblocksOf(node: JSONContent): ArticleInline[][] {
  if (node.type === "paragraph" || node.type === "heading") return [inlineFromJSON(node.content)];
  return (node.content ?? []).flatMap(textblocksOf);
}

export function docToBlocks(doc: JSONContent): ArticleBodyBlock[] {
  return (doc.content ?? []).flatMap((node): ArticleBodyBlock[] => {
    switch (node.type) {
      case "paragraph":
        return [{ type: "p", children: inlineFromJSON(node.content) }];
      case "heading":
        return [{ type: Number(node.attrs?.level ?? 2) <= 2 ? "h2" : "h3", children: inlineFromJSON(node.content) }];
      case "bulletList":
      case "orderedList":
        return [{ type: node.type === "bulletList" ? "ul" : "ol", items: textblocksOf(node) }];
      case "blockquote":
        return [{ type: "quote", paragraphs: textblocksOf(node) }];
      default:
        return textblocksOf(node).map((children) => ({ type: "p", children }));
    }
  });
}

/**
 * The format renumbers every list from 1, so a numbered run that starts at
 * another number ("2024. The year…") would lose it on the next save. Such a
 * run is read as text instead, unless it carries on from an earlier list
 * (steps with details between them), which stays a list.
 */
function keepNumbers(body: string): string {
  let run: { list: boolean; last: number } | null = null;
  let gap = false;
  /** The numbers earlier lists in this body have reached. */
  const reached = new Set<number>();
  const lines: string[] = [];
  for (const line of body.split("\n")) {
    const match = /^\s*(\d{1,9})\. /.exec(line);
    if (!match) {
      if (line.trim()) run = null;
      else gap = true;
      lines.push(line);
      continue;
    }
    const number = Number(match[1]);
    // A blank line ends a list; a number that carries straight on belongs to the same run.
    if (!run || (gap && number !== run.last + 1)) run = { list: number === 1 || reached.has(number - 1), last: number };
    else {
      // Spaced-out items are one list, or each would be numbered 1 again.
      if (gap && run.list) while (!lines[lines.length - 1].trim()) lines.pop();
      run.last = number;
    }
    gap = false;
    if (run.list) reached.add(number);
    lines.push(run.list ? line : line.replace(". ", "\\. "));
  }
  return lines.join("\n");
}

/** Editor JSON for a stored body. */
export function bodyToDoc(body: string): JSONContent {
  return blocksToDoc(parseArticleBody(keepNumbers(body)));
}

/** Canonical stored body for editor JSON. */
export function docToBody(doc: JSONContent): string {
  return serializeArticleBody(docToBlocks(doc));
}

type DocNode = { forEach: (each: (block: { toJSON: () => JSONContent }) => void) => void };

const writtenBlocks = new WeakMap<object, string>();

/**
 * `docToBody` for a live editor document, run on every keystroke. Blocks are
 * written independently and ProseMirror keeps an unchanged one as the same
 * object, so only the block being typed in is serialised again.
 */
export function nodeToBody(doc: DocNode): string {
  const parts: string[] = [];
  doc.forEach((block) => {
    let part = writtenBlocks.get(block);
    if (part === undefined) writtenBlocks.set(block, (part = docToBody({ content: [block.toJSON()] })));
    if (part) parts.push(part);
  });
  return parts.join("\n\n");
}

/** The stored text a body would have after an untouched editor round trip. */
export function canonicalBody(body: string): string {
  return serializeArticleBody(parseArticleBody(keepNumbers(body)));
}
