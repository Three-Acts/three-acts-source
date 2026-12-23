/*
 * Reshapes clipboard HTML that the body format can't hold, before the editor
 * schema reduces it: tables become one line per row, Word's and nested lists
 * become flat lists, and a numbered list whose numbers a flat list from 1 would
 * change keeps them as text. Words and labels are never dropped. Anything else is returned exactly as it came.
 */

const NEEDS_WORK = /<table[\s>]|mso-list|<[uo]l[\s>]/i;
/** Cell content that marks a table as page layout rather than rows of values. */
const LAYOUT = "h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table";

export function normalizePastedHtml(html: string): string {
  if (!NEEDS_WORK.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  // A table inside a list item becomes its rows first, so that the numbering is judged on what the item then holds.
  const itemTables = (page: Document) => tables(page, "li table");
  const changed = [wordLists, splitLists, itemTables, plainLists, tables].map((step) => step(doc));
  return changed.includes(true) ? doc.body.innerHTML : html;
}

/** What a paste loses without a trace that would be noticed: the body has neither mark. */
export function pasteNotice(html: string): string {
  return [
    /<(s|strike|del)[\s>]|text-decoration[\w-]*:[^;"']*line-through/i.test(html) && "Struck-through text is now ordinary text. Check it, or delete it.",
    /\shref\s*=\s*["']?tel:/i.test(html) && "Phone links can’t go in the body, so only their text was kept."
  ].filter(Boolean).join(" ");
}

/** Word's marker ("·", "o", "3.") sits in a span styled `mso-list:Ignore`. */
function takeMarker(item: Element): string {
  const marker = [...item.querySelectorAll("span[style]")].find((span) => /mso-list:\s*ignore/i.test(span.getAttribute("style") ?? ""));
  if (!marker) return "";
  const text = (marker.textContent ?? "").replace(/\u00a0/g, " ").trim();
  marker.remove();
  return text;
}

/** A lone symbol, or one of the letters Word's symbol fonts draw as a bullet. Anything else is a label. */
const BULLET = /^([^\p{L}\p{N}]|[oØüvq])$/u;

/** Comments and the white space between tags: nothing a reader sees. */
const isUnseen = (node: Node) => node.nodeType === Node.COMMENT_NODE || (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim());

/** The node before or after this one that a reader would see. */
function neighbour(node: Node, side: "previousSibling" | "nextSibling"): Node | null {
  let next = node[side];
  while (next && isUnseen(next)) next = next[side];
  return next;
}

/**
 * Word writes a list as paragraphs carrying `mso-list:lN levelN lfoN`. Bullets,
 * and numbers running from "1.", become lists (the format has no nesting, so
 * levels of bullets join). Any other marker stays in front of its text, and then
 * so do the numbers around it, so that an outline reads one way throughout.
 */
function wordLists(doc: Document): boolean {
  const isItem = (node: Node | null | undefined): node is HTMLElement =>
    node?.nodeName === "P" && /mso-list:\s*l\d+\s+level\d+/i.test((node as Element).getAttribute("style") ?? "");
  let changed = false;
  for (const first of [...doc.body.querySelectorAll("p")]) {
    if (!isItem(first)) continue;
    const items: HTMLElement[] = [];
    for (let next: Node | null = first; isItem(next); next = neighbour(next, "nextSibling")) items.push(next);
    changed = true;
    let list = null as Element | null;
    let listLevel = 0;
    const numberedLists: Element[] = [];
    const markers = new Map<Element, string>();
    let spelled = false;
    for (const item of items) {
      const level = Number(/level(\d+)/i.exec(item.getAttribute("style") ?? "")?.[1] ?? 1);
      const marker = takeMarker(item);
      const bullet = BULLET.test(marker);
      const number = Number(/^(\d+)\.$/.exec(marker)?.[1] ?? 0);
      item.removeAttribute("style");
      item.removeAttribute("class");
      const carriesOn = bullet
        ? list?.tagName === "UL"
        : list?.tagName === "OL" && level === listLevel && number === list.children.length + 1;
      if (!carriesOn) {
        list = bullet || number === 1 ? doc.createElement(bullet ? "ul" : "ol") : null;
        listLevel = level;
        if (list) item.before(list);
        if (list?.tagName === "OL") numberedLists.push(list);
      }
      if (!list) {
        if (marker) {
          item.prepend(`${marker} `);
          spelled = true;
        }
        continue;
      }
      const entry = doc.createElement("li");
      entry.append(...item.childNodes);
      markers.set(entry, marker);
      list.append(entry);
      item.remove();
    }
    if (!spelled) continue;
    for (const numberedList of numberedLists) {
      numberedList.replaceWith(...[...numberedList.children].map((entry) => {
        const line = paragraph(doc, [...entry.childNodes]);
        line.prepend(`${markers.get(entry)} `);
        return line;
      }));
    }
  }
  return changed;
}

/** The list just before this one with nothing to read between them, looking through the wrappers Word online adds. */
function previousList(list: Element): Element | null {
  let node: Element = list;
  while (!neighbour(node, "previousSibling") && node.parentElement && node.parentElement.tagName !== "BODY") node = node.parentElement;
  let previous = neighbour(node, "previousSibling") as Element | null;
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
    // Deeper bullets join; deeper numbers would renumber the items after them.
    const deeper = online && list.tagName === "UL" && before.tagName === "UL" && Number(list.querySelector("li")?.getAttribute("data-aria-level") ?? 1) > 1;
    const carriesOn = list.tagName === before.tagName && (list.tagName === "OL"
      // Items that set their own numbers leave no count to carry on from.
      ? startOf(list) !== 1 && startOf(list) === startOf(before) + top && !before.querySelector(":scope > li[value]")
      : online);
    if (!deeper && !carriesOn) continue;
    before.append(...list.childNodes);
    // The emptied wrappers would otherwise hide this list from the next piece.
    let empty: Element = list;
    while (empty.parentElement && empty.parentElement.tagName !== "BODY" && empty.parentElement.childNodes.length === 1) empty = empty.parentElement;
    empty.remove();
    changed = true;
  }
  return changed;
}

const BLOCK = /^(P|DIV|PRE|UL|OL|LI|TABLE|BLOCKQUOTE|H[1-6]|HR|FIGURE|SECTION|ARTICLE|HEADER|FOOTER|DL|DT|DD)$/;
const isList = (node: Node) => node.nodeName === "UL" || node.nodeName === "OL";

/** An ordered list numbered 1, 2, 3 rather than lettered: only its numbers can be written out faithfully. */
function isDecimal(list: Element): boolean {
  if (list.tagName !== "OL" || !["1", null].includes(list.getAttribute("type")) || list.hasAttribute("reversed")) return false;
  return ![list, ...list.querySelectorAll(":scope > li")].some((element) => {
    const style = /list-style(?:-type)?:\s*([a-z-]+)/i.exec(element.getAttribute("style") ?? "")?.[1];
    return Boolean(style && !/^(decimal|outside|inside|none)$/i.test(style));
  });
}

/** How many paragraphs the editor makes of this content. */
function paragraphCount(nodes: Iterable<Node>): number {
  let count = 0;
  let inline = false;
  for (const node of nodes) {
    if (node.nodeType === Node.ELEMENT_NODE && BLOCK.test((node as Element).tagName)) {
      const element = node as Element;
      count += [...element.children].some((child) => BLOCK.test(child.tagName)) ? paragraphCount(element.childNodes) : 1;
      inline = false;
    } else if (!isUnseen(node) && !inline) {
      count++;
      inline = true;
    }
  }
  return count;
}

/** Whether keeping this as one list, numbered from 1 with one item a paragraph, would change a number. */
function renumbers(list: Element): boolean {
  if (!isDecimal(list)) return false;
  if (startOf(list) !== 1 || list.querySelector(":scope > li[value]")) return true;
  // Anything before an item that isn't exactly one paragraph pushes its number along.
  return [...list.childNodes].filter((child) => !isUnseen(child)).slice(0, -1)
    .some((child) => child.nodeName !== "LI" || paragraphCount(child.childNodes) !== 1);
}

/** An item's content, split around the lists nested in it (also inside its wrappers). */
function contentAndLists(node: Node): Array<Node | Node[]> {
  const parts: Array<Node | Node[]> = [];
  let run: Node[] = [];
  const end = () => {
    if (run.some((child) => !isUnseen(child))) parts.push(run);
    run = [];
  };
  for (const child of [...node.childNodes]) {
    if (isList(child)) {
      end();
      parts.push(child);
    } else if (child.nodeType === Node.ELEMENT_NODE && (child as Element).querySelector("ul,ol")) {
      end();
      parts.push(...contentAndLists(child));
    } else run.push(child);
  }
  end();
  return parts;
}

/** Inline runs wrapped in paragraphs, blocks as they are, so neighbours don't run together. */
function asBlocks(doc: Document, nodes: Node[]): Element[] {
  const blocks: Element[] = [];
  let inline: Node[] = [];
  const end = () => {
    if (inline.some((node) => !isUnseen(node))) blocks.push(paragraph(doc, inline));
    inline = [];
  };
  for (const node of nodes) {
    if (node.nodeType === Node.ELEMENT_NODE && BLOCK.test((node as Element).tagName)) {
      end();
      blocks.push(node as Element);
    } else inline.push(node);
  }
  end();
  return blocks;
}

/** An item's content with its number in front of the first words. */
function numbered(doc: Document, number: number, nodes: Node[]): Element[] {
  const blocks = asBlocks(doc, nodes);
  let target = blocks[0];
  while (target?.firstElementChild && BLOCK.test(target.firstElementChild.tagName) && [...target.childNodes].find((node) => !isUnseen(node)) === target.firstElementChild) {
    target = target.firstElementChild;
  }
  if (!target || /^(TABLE|UL|OL|HR)$/.test(target.tagName)) return [paragraph(doc, [doc.createTextNode(`${number}.`)]), ...blocks];
  target.prepend(`${number}. `);
  return blocks;
}

/**
 * A list and everything nested in it, in reading order. With `keepNumbers`,
 * numbered items become paragraphs carrying their numbers; all other items
 * stay in lists, one level deep.
 */
function flatten(doc: Document, root: Element, keepNumbers: boolean): Element[] {
  const output: Element[] = [];
  const add = (tag: string, nodes: Node[]) => {
    let list = output[output.length - 1];
    if (list?.tagName !== tag) output.push((list = doc.createElement(tag.toLowerCase())));
    const item = doc.createElement("li");
    item.append(...nodes);
    list.append(item);
  };
  const walk = (list: Element) => {
    const written = keepNumbers && isDecimal(list);
    // Without numbers to keep, everything joins one list of the outer kind.
    const tag = keepNumbers ? list.tagName : root.tagName;
    let number = startOf(list);
    for (const child of [...list.childNodes]) {
      if (isUnseen(child)) continue;
      if (isList(child)) {
        walk(child as Element);
        continue;
      }
      const item = child.nodeName === "LI";
      // Zero is a number too: only what has none is left without one.
      let own = item ? Number((child as Element).getAttribute("value") ?? number) : undefined;
      if (own !== undefined) number = own + 1;
      for (const part of item ? contentAndLists(child) : [[child]]) {
        if (!Array.isArray(part)) walk(part as Element);
        else if (!written) add(tag, part);
        else if (own !== undefined) {
          output.push(...numbered(doc, own, part));
          own = undefined;
        } else output.push(...asBlocks(doc, part));
      }
    }
  };
  walk(root);
  return output;
}

/**
 * The format has no nesting and numbers every list from 1. Nested items join
 * their list in order; where that would change a number, the numbers are
 * written out as text instead.
 */
function plainLists(doc: Document): boolean {
  let changed = false;
  for (const list of [...doc.body.querySelectorAll("ul,ol")].filter((found) => !found.parentElement?.closest("ul,ol"))) {
    const nested = Boolean(list.querySelector("ul,ol"));
    const keepNumbers = nested ? [list, ...list.querySelectorAll("ol")].some(isDecimal) : renumbers(list);
    if (!nested && !keepNumbers) continue;
    list.replaceWith(...flatten(doc, list, keepNumbers));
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
function tables(doc: Document, selector = "table"): boolean {
  const found = [...doc.body.querySelectorAll(selector)].reverse();
  for (const table of found) {
    const rows = [...table.querySelectorAll("tr")].filter((row) => row.closest("table") === table)
      .map((row) => [...row.children].filter((cell) => /^T[DH]$/.test(cell.tagName)));
    const cells = rows.flat();
    const layout = rows.every((row) => row.length < 2) || cells.some((cell) => cell.querySelector(LAYOUT) || cell.querySelectorAll(":scope > p").length > 3);
    const output: Node[] = [];
    const caption = table.querySelector(":scope > caption");
    if (caption?.textContent?.trim()) output.push(paragraph(doc, cellContent(caption)));
    if (layout) {
      for (const cell of cells) {
        if (cell.querySelector(`p,div,${LAYOUT}`)) output.push(...asBlocks(doc, [...cell.childNodes]));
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
