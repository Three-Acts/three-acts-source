/*
 * Reshapes clipboard HTML that the body format can't hold, before the editor
 * schema reduces it: tables become one line per row, Word's and nested lists
 * become flat lists, and a numbered list that doesn't start at 1 keeps its
 * numbers as text. Anything else is returned exactly as it came.
 */

const NEEDS_WORK = /<table[\s>]|mso-list|<[uo]l[\s>]/i;
/** Cell content that marks a table as page layout rather than rows of values. */
const LAYOUT = "h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table";

export function normalizePastedHtml(html: string): string {
  if (!NEEDS_WORK.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const changed = [wordLists, nestedLists, splitLists, numberedLists, tables].map((step) => step(doc));
  return changed.includes(true) ? doc.body.innerHTML : html;
}

/** Word's marker ("·", "o", "3.") sits in a span styled `mso-list:Ignore`. */
function takeMarker(item: Element): string {
  const marker = [...item.querySelectorAll("span[style]")].find((span) => /mso-list:\s*ignore/i.test(span.getAttribute("style") ?? ""));
  if (!marker) return "";
  const text = (marker.textContent ?? "").replace(/\u00a0/g, " ").trim();
  marker.remove();
  return text;
}

/**
 * Word writes a list as paragraphs carrying `mso-list:lN levelN lfoN`. Each run
 * of them becomes one list; deeper levels join it, as the format has no nesting.
 */
function wordLists(doc: Document): boolean {
  const isItem = (element: Element | null | undefined): element is HTMLElement =>
    element?.tagName === "P" && /mso-list:\s*l\d+\s+level\d+/i.test(element.getAttribute("style") ?? "");
  let changed = false;
  for (const first of [...doc.body.querySelectorAll("p")]) {
    if (!isItem(first)) continue;
    const items: HTMLElement[] = [];
    for (let next: Element | null = first; isItem(next); next = next.nextElementSibling) items.push(next);
    changed = true;
    let list = null as Element | null;
    let literal = false;
    for (const item of items) {
      const level = Number(/level(\d+)/i.exec(item.getAttribute("style") ?? "")?.[1] ?? 1);
      const marker = takeMarker(item);
      const number = /^\(?(\d+|[a-z]|[ivxlc]+)[.)]$/i.exec(marker)?.[1];
      const tag = number ? "OL" : "UL";
      // A new list: the first item, a change of kind at the top level, or numbering that begins again.
      if ((!list && !literal) || (level === 1 && (number === "1" || (literal ? "OL" : list?.tagName) !== tag))) {
        literal = Boolean(number && /^\d+$/.test(number) && number !== "1");
        list = literal ? null : doc.createElement(tag);
        if (list) item.before(list);
      }
      item.removeAttribute("style");
      item.removeAttribute("class");
      if (!list) {
        item.prepend(`${marker} `);
        continue;
      }
      const entry = doc.createElement("li");
      entry.append(...item.childNodes);
      list.append(entry);
      item.remove();
    }
  }
  return changed;
}

/** The format has no nesting: deeper items join their list in order, instead of splitting it and restarting its numbers. */
function nestedLists(doc: Document): boolean {
  const outer = [...doc.body.querySelectorAll("ul,ol")].filter((list) => !list.parentElement?.closest("ul,ol") && list.querySelector("ul,ol"));
  for (const list of outer) {
    const items = [...list.querySelectorAll("li")];
    for (const item of items) for (const inner of item.querySelectorAll("ul,ol")) inner.remove();
    list.replaceChildren(...items.filter((item) => item.textContent?.trim()));
  }
  return outer.length > 0;
}

/** The list just before this one, looking through the wrappers Word online adds. */
function previousList(list: Element): Element | null {
  let node = list;
  while (!node.previousElementSibling && node.parentElement && node.parentElement.tagName !== "BODY") node = node.parentElement;
  let previous = node.previousElementSibling;
  while (previous?.tagName === "DIV" && previous.children.length === 1) previous = previous.children[0];
  return previous?.tagName === "UL" || previous?.tagName === "OL" ? previous : null;
}

const startOf = (list: Element) => Number(list.getAttribute("start") ?? 1);

/** Word online gives every item its own list, each numbered one with its own start: pieces that carry on are joined. */
function splitLists(doc: Document): boolean {
  let changed = false;
  for (const list of [...doc.body.querySelectorAll("ul,ol")]) {
    const before = previousList(list);
    if (!before) continue;
    const online = Boolean(list.closest(".ListContainerWrapper") && before.closest(".ListContainerWrapper"));
    const top = before.querySelectorAll(":scope > li:not([data-aria-level]), :scope > li[data-aria-level='1']").length;
    const deeper = online && Number(list.querySelector("li")?.getAttribute("data-aria-level") ?? 1) > 1;
    const carriesOn = list.tagName === before.tagName && (list.tagName === "OL"
      ? startOf(list) !== 1 && startOf(list) === startOf(before) + top
      : online);
    if (!deeper && !carriesOn) continue;
    before.append(...list.children);
    // The emptied wrappers would otherwise hide this list from the next piece.
    let empty: Element = list;
    while (empty.parentElement && empty.parentElement.tagName !== "BODY" && empty.parentElement.childNodes.length === 1) empty = empty.parentElement;
    empty.remove();
    changed = true;
  }
  return changed;
}

/** A numbered list starting at another number is written out as text, so the numbers survive. */
function numberedLists(doc: Document): boolean {
  let changed = false;
  for (const list of [...doc.body.querySelectorAll("ol[start]")]) {
    let number = startOf(list);
    if (!Number.isInteger(number) || number === 1) continue;
    list.replaceWith(...[...list.querySelectorAll(":scope > li")].map((item) => {
      const own = item.querySelector(":scope > p") ?? item;
      return paragraph(doc, [doc.createTextNode(`${number++}. `), ...own.childNodes]);
    }));
    changed = true;
  }
  return changed;
}

/** A cell's content on one line: blocks and breaks become spaces, marks and links stay. */
function cellContent(cell: Element): Node[] {
  for (const br of cell.querySelectorAll("br")) br.replaceWith(" ");
  for (const block of [...cell.querySelectorAll("p,div")].reverse()) block.replaceWith(" ", ...block.childNodes, " ");
  cell.normalize();
  const nodes = [...cell.childNodes];
  // Indentation in the source would show as stray spaces around the value.
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (first?.nodeType === Node.TEXT_NODE) first.textContent = (first.textContent ?? "").trimStart();
  if (last?.nodeType === Node.TEXT_NODE) last.textContent = (last.textContent ?? "").trimEnd();
  return nodes;
}

function paragraph(doc: Document, nodes: Node[]): Element {
  const element = doc.createElement("p");
  element.append(...nodes);
  return element;
}

/**
 * Rows of values become one paragraph each, cells separated by " | ". A table
 * used for layout (one column, or cells holding headings or lists) is unwrapped.
 */
function tables(doc: Document): boolean {
  const found = [...doc.body.querySelectorAll("table")].reverse();
  for (const table of found) {
    const rows = [...table.querySelectorAll("tr")].filter((row) => row.closest("table") === table)
      .map((row) => [...row.children].filter((cell) => /^T[DH]$/.test(cell.tagName)));
    const cells = rows.flat();
    const layout = rows.every((row) => row.length < 2) || cells.some((cell) => cell.querySelector(LAYOUT) || cell.querySelectorAll(":scope > p").length > 3);
    const output: Node[] = [];
    const caption = table.querySelector(":scope > caption");
    if (caption?.textContent?.trim()) output.push(paragraph(doc, cellContent(caption)));
    if (cells.length === 1) output.push(...cells[0].childNodes);
    else if (layout) {
      for (const cell of cells) {
        if (cell.querySelector(`p,div,${LAYOUT}`)) output.push(...cell.childNodes);
        else if (cell.textContent?.trim()) output.push(paragraph(doc, cellContent(cell)));
      }
    } else {
      for (const row of rows) {
        if (!row.some((cell) => cell.textContent?.trim())) continue;
        output.push(paragraph(doc, row.flatMap((cell, index) => [...(index ? [doc.createTextNode(" | ")] : []), ...cellContent(cell)])));
      }
    }
    table.replaceWith(...output);
  }
  return found.length > 0;
}
