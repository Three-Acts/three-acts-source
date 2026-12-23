import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactElement } from "react";
import { Extension } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Popover } from "@base-ui/react/popover";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { Toolbar } from "@base-ui/react/toolbar";
import { ArrowBendUpLeftIcon, ArrowBendUpRightIcon, CodeIcon, LinkSimpleIcon, ListBulletsIcon, ListNumbersIcon, ParagraphIcon, QuotesIcon, TextBIcon, TextHThreeIcon, TextHTwoIcon, TextItalicIcon, WarningIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { isMac } from "../../lib/platform";
import { isSafeHref } from "@three-acts/sdk/content";
import { Button, Tooltip, focusRing, inputVariants, PopoverPopup } from "../atoms";
import { bodyToDoc, canonicalBody, nodeToBody } from "./convert";
import { normalizePastedHtml, pasteNotice } from "./paste";
import { LINK_SHORTCUT_EVENT, bodyExtensions } from "./extensions";
import "./prose.css";

const IMAGE_REFUSED_MESSAGE = "Images can't go in the body — use the Cover image or Images field.";
const FILE_REFUSED_MESSAGE = "Files can't go in the body — only text can be pasted or dropped here.";
const UNSAFE_LINK_MESSAGE = "Use a full web address (https://…), a mailto: address, or a site path that starts with /.";

type LinkSelectionRange = { from: number; to: number };

const linkSelectionKey = new PluginKey<LinkSelectionRange | null>("cms-link-selection");
const createLinkSelectionExtension = () => Extension.create({
  name: "cmsLinkSelection",
  addProseMirrorPlugins() {
    return [new Plugin<LinkSelectionRange | null>({
      key: linkSelectionKey,
      state: {
        init: () => null,
        apply(transaction, range) {
          const requested = transaction.getMeta(linkSelectionKey) as LinkSelectionRange | null | undefined;
          if (requested !== undefined) return requested;
          if (!range || !transaction.docChanged) return range;
          const from = transaction.mapping.map(range.from, 1);
          const to = transaction.mapping.map(range.to, -1);
          return from < to ? { from, to } : null;
        }
      },
      props: {
        decorations(state) {
          const range = linkSelectionKey.getState(state);
          return range ? DecorationSet.create(state.doc, [Decoration.inline(range.from, range.to, { class: "cms-link-selection" })]) : null;
        }
      }
    })];
  }
});

function linkSelectionRange(editor: Editor): LinkSelectionRange | null {
  return editor.isDestroyed ? null : linkSelectionKey.getState(editor.state) ?? null;
}

/** A native selection can update one frame before ProseMirror's state does. */
function domTextSelection(editor: Editor): LinkSelectionRange | null {
  if (editor.isDestroyed) return null;
  const selection = window.getSelection();
  const { dom } = editor.view;
  if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode ||
    !dom.contains(selection.anchorNode) || !dom.contains(selection.focusNode)) return null;
  try {
    const anchor = editor.view.posAtDOM(selection.anchorNode, selection.anchorOffset);
    const head = editor.view.posAtDOM(selection.focusNode, selection.focusOffset);
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);
    return from < to ? { from, to } : null;
  } catch {
    return null;
  }
}

export type RichTextEditorProps = {
  /** Id of the editable element, for the field's label and help text wiring. */
  id: string;
  labelledBy: string;
  describedBy?: string;
  /** The message saying what is wrong with the value, while there is one. */
  errorId?: string;
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  required?: boolean;
  placeholder?: string;
  /** A shorter editing area for secondary rich-text fields (FAQ answers). */
  compact?: boolean;
};

// --- Shortcut labels ---------------------------------------------------------------

/** "⌥⌘2" on macOS, "Ctrl+Alt+2" elsewhere. */
function shortcutLabel(...keys: Array<"mod" | "alt" | "shift" | string>): string {
  if (isMac) {
    const order = ["alt", "shift", "mod"];
    const symbols: Record<string, string> = { alt: "⌥", shift: "⇧", mod: "⌘" };
    const modifiers = order.filter((key) => keys.includes(key)).map((key) => symbols[key]).join("");
    return modifiers + keys.filter((key) => !order.includes(key)).join("").toUpperCase();
  }
  const names: Record<string, string> = { mod: "Ctrl", alt: "Alt", shift: "Shift" };
  return ["mod", "alt", "shift"].filter((key) => keys.includes(key)).map((key) => names[key]).concat(keys.filter((key) => !(key in names)).map((key) => key.toUpperCase())).join("+");
}

/** `aria-keyshortcuts` value, e.g. "Meta+B" / "Control+B". */
function ariaShortcut(...keys: string[]): string {
  const names: Record<string, string> = { mod: isMac ? "Meta" : "Control", alt: "Alt", shift: "Shift" };
  return keys.map((key) => names[key] ?? key.toUpperCase()).join("+");
}

// --- Link input -------------------------------------------------------------------

/** Accepts what editors usually paste: a bare domain gets https://, a bare address gets mailto:. */
function normalizeHrefInput(raw: string): string {
  const value = raw.trim();
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(value)) return `mailto:${value}`;
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#]\S*)?$/i.test(value)) return `https://${value}`;
  return value;
}

// --- Toolbar ----------------------------------------------------------------------

// 24px targets for a mouse; 40px under a coarse pointer, where the toolbar
// also becomes one horizontally scrollable row (see RichTextToolbar).
const toolbarButtonClass = cn(
  "grid size-6 shrink-0 place-items-center rounded-cms text-cms-muted transition-colors hover:bg-cms-raised hover:text-cms-text pointer-coarse:size-10",
  "data-pressed:bg-cms-raised data-pressed:text-cms-text aria-pressed:bg-cms-raised aria-pressed:text-cms-text",
  "disabled:cursor-not-allowed disabled:opacity-40 data-disabled:cursor-not-allowed data-disabled:opacity-40",
  focusRing
);

function ToolbarTooltip({ children, label, shortcut }: { children: ReactElement<Record<string, unknown>>; label: string; shortcut?: string }) {
  return <Tooltip content={shortcut ? <span>{label} <span className="text-cms-subtle">{shortcut}</span></span> : label} side="top">{children}</Tooltip>;
}

/**
 * Home and End jump to the first and last toolbar item. Base UI's Toolbar
 * roves with the arrow keys only; focusing an item makes it the roving tab
 * stop. Keys from the link popover's input (portalled, but still a React
 * child) are left alone.
 */
function moveToToolbarEdge(event: KeyboardEvent<HTMLDivElement>) {
  if ((event.key !== "Home" && event.key !== "End") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target as Node;
  if (!event.currentTarget.contains(target) || (target instanceof HTMLElement && target.closest("input, textarea"))) return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled])"));
  const next = event.key === "Home" ? items[0] : items[items.length - 1];
  if (next) {
    event.preventDefault();
    next.focus();
  }
}

/** Keeps the editor's selection when a toolbar button is clicked with the mouse. */
const keepSelection = (event: { preventDefault: () => void }) => event.preventDefault();

type ToolbarState = {
  block: "paragraph" | "h2" | "h3";
  bold: boolean;
  italic: boolean;
  code: boolean;
  link: boolean;
  bulletList: boolean;
  orderedList: boolean;
  blockquote: boolean;
  canParagraph: boolean;
  canH2: boolean;
  canH3: boolean;
  canBulletList: boolean;
  canOrderedList: boolean;
  canBlockquote: boolean;
  canMarks: boolean;
  canUndo: boolean;
  canRedo: boolean;
};

function selectToolbarState({ editor }: { editor: Editor }): ToolbarState {
  const can = () => editor.can().chain();
  return {
    block: editor.isActive("heading", { level: 2 }) ? "h2" : editor.isActive("heading", { level: 3 }) ? "h3" : "paragraph",
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    code: editor.isActive("code"),
    link: editor.isActive("link"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    // Setting the current block type is a no-op, which `can()` reports as false; it is still available.
    canParagraph: can().setParagraph().run() || (!editor.isActive("heading") && editor.isActive("paragraph")),
    canH2: can().setHeading({ level: 2 }).run() || editor.isActive("heading", { level: 2 }),
    canH3: can().setHeading({ level: 3 }).run() || editor.isActive("heading", { level: 3 }),
    canBulletList: can().toggleBulletList().run(),
    canOrderedList: can().toggleOrderedList().run(),
    canBlockquote: can().toggleBlockquote().run(),
    canMarks: can().toggleBold().run(),
    canUndo: can().undo().run(),
    canRedo: can().redo().run()
  };
}

/**
 * The current selection's box, for anchoring the link popover under the text
 * it edits rather than under the toolbar, where it would cover that text. A
 * selection that wraps spans the editor's width from its first line to its last.
 */
function selectionRect(editor: Editor): DOMRect {
  try {
    const { view, state } = editor;
    const start = view.coordsAtPos(state.selection.from);
    const end = view.coordsAtPos(state.selection.to, -1);
    const box = view.dom.getBoundingClientRect();
    const sameLine = Math.abs(start.top - end.top) < 2;
    const left = sameLine ? Math.min(start.left, end.left) : box.left;
    const right = sameLine ? Math.max(start.right, end.right, left + 1) : box.right;
    return new DOMRect(left, start.top, right - left, Math.max(end.bottom - start.top, 1));
  } catch {
    // The view can be mid-teardown while the popover closes.
    return editor.isDestroyed ? new DOMRect() : editor.view.dom.getBoundingClientRect();
  }
}

type LinkPopoverProps = {
  editor: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  active: boolean;
  disabled: boolean;
};

/** The add/edit form. It mounts each time the popover opens, so it starts from the current link. */
function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const inputId = useId();
  const messageId = useId();
  // Fixed for this opening, so the actions do not shift (or unmount under the pointer) as the link changes.
  const [active] = useState(() => editor.isActive("link"));
  const [href, setHref] = useState(() => String(editor.getAttributes("link").href ?? ""));
  const [error, setError] = useState<string | null>(null);
  const focusInput = () => document.getElementById(inputId)?.focus();

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const next = normalizeHrefInput(href);
    if (!next || !isSafeHref(next)) {
      setError(next ? UNSAFE_LINK_MESSAGE : "Enter a link address.");
      focusInput();
      return;
    }

    const savedRange = linkSelectionRange(editor);
    const chain = editor.chain().focus();
    if (savedRange) chain.setTextSelection(savedRange).setLink({ href: next }).run();
    else if (editor.isActive("link")) chain.extendMarkRange("link").setLink({ href: next }).run();
    else if (editor.state.selection.empty) chain.insertContent({ type: "text", text: next, marks: [{ type: "link", attrs: { href: next } }] }).run();
    else chain.setLink({ href: next }).run();
    onDone();
  };

  const remove = () => {
    const savedRange = linkSelectionRange(editor);
    const chain = editor.chain().focus();
    if (savedRange) chain.setTextSelection(savedRange).extendMarkRange("link").unsetLink().run();
    else chain.extendMarkRange("link").unsetLink().run();
    onDone();
  };

  return (
    <form className="grid gap-2" noValidate onSubmit={apply}>
      <label className="text-ui font-medium text-cms-muted" htmlFor={inputId}>Link address</label>
      {/* A plain input, not the Base UI Field control: the popover renders inside the body's
          FormField, whose label and description must not leak onto this input. */}
      <input
        aria-describedby={messageId}
        aria-invalid={error ? true : undefined}
        autoComplete="off"
        autoFocus
        className={cn(inputVariants(), "font-mono")}
        id={inputId}
        inputMode="url"
        onChange={(event) => {
          setHref(event.target.value);
          setError(null);
        }}
        placeholder="https://… or /shop/…"
        spellCheck={false}
        value={href}
      />
      {/* role=alert announces a rejected link once; otherwise this is plain help text. */}
      {error ? (
        <p className="m-0 flex items-start gap-1.5 text-ui text-cms-danger" id={messageId} role="alert"><WarningIcon aria-hidden="true" className="mt-0.5 shrink-0" size={12} />{error}</p>
      ) : (
        <p className="m-0 text-ui text-cms-subtle" id={messageId}>A web address, mailto: or a site path like /shop/kettle. Enter applies, Esc cancels.</p>
      )}
      <div className="mt-1 flex items-center justify-between gap-2">
        {active ? <Button onClick={remove} variant="ghost">Remove link</Button> : <span />}
        <div className="flex gap-2">
          <Button onClick={onDone} variant="ghost">Cancel</Button>
          <Button type="submit" variant="primary">Apply</Button>
        </div>
      </div>
    </form>
  );
}

function LinkPopover({ editor, open, onOpenChange, active, disabled }: LinkPopoverProps) {
  // Read live, so the popover follows the selection when the page scrolls.
  // `contextElement` is a getter so the editor view is only read once the popover positions.
  const selectionAnchor = useMemo(
    () => ({
      get contextElement() {
        return editor.isDestroyed ? undefined : editor.view.dom;
      },
      getBoundingClientRect: () => selectionRect(editor)
    }),
    [editor]
  );
  // Every way out (Apply, Remove, Cancel, Escape, a click elsewhere) returns to the editor with its
  // selection, once the popup has unmounted and released focus.
  const close = () => {
    const savedRange = linkSelectionRange(editor);
    if (savedRange && !editor.isDestroyed) editor.commands.setTextSelection(savedRange);
    onOpenChange(false);
    requestAnimationFrame(() => {
      if (!editor.isDestroyed) editor.commands.focus();
    });
  };

  return (
    <Popover.Root onOpenChange={(next) => (next ? onOpenChange(true) : close())} open={open}>
      <ToolbarTooltip label={active ? "Edit link" : "Link"} shortcut={shortcutLabel("mod", "k")}>
        <Toolbar.Button
          aria-keyshortcuts={ariaShortcut("mod", "k")}
          aria-label={active ? "Edit link" : "Link"}
          aria-pressed={active}
          className={toolbarButtonClass}
          disabled={disabled}
          focusableWhenDisabled
          onMouseDown={keepSelection}
          render={<Popover.Trigger />}
        >
          <LinkSimpleIcon aria-hidden="true" size={15} />
        </Toolbar.Button>
      </ToolbarTooltip>
      {/* Below the selection; flips above it when there is no room, and keeps
          clear of the viewport edges, so it never sits on the text being linked. */}
      <PopoverPopup
        align="start"
        anchor={selectionAnchor}
        aria-label={active ? "Edit link" : "Add link"}
        className="w-[min(22rem,calc(100vw-2rem))] p-3"
        collisionAvoidance={{ side: "flip", align: "shift" }}
        collisionPadding={12}
        finalFocus={false}
        sideOffset={8}
      >
        <LinkForm editor={editor} onDone={close} />
      </PopoverPopup>
    </Popover.Root>
  );
}

/** Flat snapshot of primitives: a shallow compare is exact. */
function sameToolbarState(a: ToolbarState, b: ToolbarState | null): boolean {
  if (!b) return false;
  for (const key of Object.keys(a) as Array<keyof ToolbarState>) if (a[key] !== b[key]) return false;
  return true;
}

/**
 * Memoised, and its props are stable, so typing never re-renders it: it
 * renders only when its own active-state snapshot changes (bold on/off,
 * block type, undo available, …).
 */
const RichTextToolbar = memo(function RichTextToolbar({ editor, editorId, linkOpen, onLinkOpenChange }: { editor: Editor; editorId: string; linkOpen: boolean; onLinkOpenChange: (open: boolean) => void }) {
  const state = useEditorState({ editor, selector: selectToolbarState, equalityFn: sameToolbarState });
  const run = (command: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => command(editor.chain().focus()).run();

  const blocks = [
    { value: "paragraph", label: "Paragraph", shortcut: ["mod", "alt", "0"], icon: ParagraphIcon, enabled: state.canParagraph, action: () => run((chain) => chain.setParagraph()) },
    { value: "h2", label: "Heading 2", shortcut: ["mod", "alt", "2"], icon: TextHTwoIcon, enabled: state.canH2, action: () => run((chain) => chain.setHeading({ level: 2 })) },
    { value: "h3", label: "Heading 3", shortcut: ["mod", "alt", "3"], icon: TextHThreeIcon, enabled: state.canH3, action: () => run((chain) => chain.setHeading({ level: 3 })) }
  ] as const;

  const marks = [
    { key: "bold", label: "Bold", shortcut: ["mod", "b"], icon: TextBIcon, pressed: state.bold, action: () => run((chain) => chain.toggleBold()) },
    { key: "italic", label: "Italic", shortcut: ["mod", "i"], icon: TextItalicIcon, pressed: state.italic, action: () => run((chain) => chain.toggleItalic()) },
    { key: "code", label: "Inline code", shortcut: ["mod", "e"], icon: CodeIcon, pressed: state.code, action: () => run((chain) => chain.toggleCode()) }
  ] as const;

  const structures = [
    { key: "bulletList", label: "Bulleted list", shortcut: ["mod", "shift", "8"], icon: ListBulletsIcon, pressed: state.bulletList, enabled: state.canBulletList, action: () => run((chain) => chain.toggleBulletList()) },
    { key: "orderedList", label: "Numbered list", shortcut: ["mod", "shift", "7"], icon: ListNumbersIcon, pressed: state.orderedList, enabled: state.canOrderedList, action: () => run((chain) => chain.toggleOrderedList()) },
    { key: "blockquote", label: "Quote", shortcut: ["mod", "shift", "b"], icon: QuotesIcon, pressed: state.blockquote, enabled: state.canBlockquote, action: () => run((chain) => chain.toggleBlockquote()) }
  ] as const;

  return (
    <Toolbar.Root
      aria-controls={editorId}
      aria-label="Formatting"
      className={cn(
        "sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-cms border-b border-cms-line-strong bg-cms-surface px-1 py-1",
        // The workspace editor below 1024px scrolls as one page under its pinned record header:
        // stick just beneath that header (its height is published by the editor frame).
        "max-lg:[#record-editor_&]:top-(--cms-editor-header-h,0px)",
        // Touch: one row that scrolls sideways instead of two rows of pinned chrome.
        "pointer-coarse:flex-nowrap pointer-coarse:overflow-x-auto pointer-coarse:overscroll-x-contain pointer-coarse:[scrollbar-width:none]"
      )}
      onKeyDown={moveToToolbarEdge}
    >
      <ToggleGroup aria-label="Text style" className="flex items-center gap-0.5" value={[state.block]}>
        {blocks.map(({ value, label, shortcut, icon: Icon, enabled, action }) => (
          <ToolbarTooltip key={value} label={label} shortcut={shortcutLabel(...shortcut)}>
            <Toolbar.Button
              aria-keyshortcuts={ariaShortcut(...shortcut)}
              aria-label={label}
              className={toolbarButtonClass}
              disabled={!enabled}
              focusableWhenDisabled
              onClick={action}
              onMouseDown={keepSelection}
              render={<Toggle value={value} />}
            >
              <Icon aria-hidden="true" size={15} />
            </Toolbar.Button>
          </ToolbarTooltip>
        ))}
      </ToggleGroup>
      <Toolbar.Separator className="mx-1 h-5 w-px shrink-0 bg-cms-line-strong" />
      {marks.map(({ key, label, shortcut, icon: Icon, pressed, action }) => (
        <ToolbarTooltip key={key} label={label} shortcut={shortcutLabel(...shortcut)}>
          <Toolbar.Button
            aria-keyshortcuts={ariaShortcut(...shortcut)}
            aria-label={label}
            className={toolbarButtonClass}
            disabled={!state.canMarks}
            focusableWhenDisabled
            onMouseDown={keepSelection}
            render={<Toggle onPressedChange={action} pressed={pressed} />}
          >
            <Icon aria-hidden="true" size={15} />
          </Toolbar.Button>
        </ToolbarTooltip>
      ))}
      <LinkPopover active={state.link} disabled={!state.canMarks} editor={editor} onOpenChange={onLinkOpenChange} open={linkOpen} />
      <Toolbar.Separator className="mx-1 h-5 w-px shrink-0 bg-cms-line-strong" />
      {structures.map(({ key, label, shortcut, icon: Icon, pressed, enabled, action }) => (
        <ToolbarTooltip key={key} label={label} shortcut={shortcutLabel(...shortcut)}>
          <Toolbar.Button
            aria-keyshortcuts={ariaShortcut(...shortcut)}
            aria-label={label}
            className={toolbarButtonClass}
            disabled={!enabled && !pressed}
            focusableWhenDisabled
            onMouseDown={keepSelection}
            render={<Toggle onPressedChange={action} pressed={pressed} />}
          >
            <Icon aria-hidden="true" size={15} />
          </Toolbar.Button>
        </ToolbarTooltip>
      ))}
      <Toolbar.Separator className="mx-1 h-5 w-px shrink-0 bg-cms-line-strong" />
      <ToolbarTooltip label="Undo" shortcut={shortcutLabel("mod", "z")}>
        <Toolbar.Button aria-keyshortcuts={ariaShortcut("mod", "z")} aria-label="Undo" className={toolbarButtonClass} disabled={!state.canUndo} focusableWhenDisabled onClick={() => run((chain) => chain.undo())} onMouseDown={keepSelection}>
          <ArrowBendUpLeftIcon aria-hidden="true" size={15} />
        </Toolbar.Button>
      </ToolbarTooltip>
      <ToolbarTooltip label="Redo" shortcut={shortcutLabel("mod", "shift", "z")}>
        <Toolbar.Button aria-keyshortcuts={ariaShortcut("mod", "shift", "z")} aria-label="Redo" className={toolbarButtonClass} disabled={!state.canRedo} focusableWhenDisabled onClick={() => run((chain) => chain.redo())} onMouseDown={keepSelection}>
          <ArrowBendUpRightIcon aria-hidden="true" size={15} />
        </Toolbar.Button>
      </ToolbarTooltip>
    </Toolbar.Root>
  );
});

// --- Editor -----------------------------------------------------------------------

/**
 * WYSIWYG editor for `format: "rich-text"` fields. The stored value is the
 * shared body format; the document converts to and from it exactly
 * (`./convert`). Opening a record never changes its value: content is set
 * without emitting, and `onChange` fires only when a transaction changes
 * what the body serializes to. A new `value` from outside (discard, reload,
 * revert to live) replaces the content silently when it differs.
 */
/** Space kept between the caret and the sticky chrome above it when the editor scrolls it into view. */
const CARET_CLEARANCE = 8;

export default function RichTextEditor({ id, labelledBy, describedBy, value, onChange, readOnly, required, placeholder, compact, errorId }: RichTextEditorProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  // How far the sticky formatting toolbar (and, on compact layouts, the pinned
  // record header above it) reaches into the scroll area when it is stuck.
  // Read live by ProseMirror's scroll-into-view, so typing or moving the caret
  // never leaves it under the toolbar.
  const [scrollEdges] = useState(() => {
    const coveredTop = () => {
      const toolbar = frameRef.current?.querySelector<HTMLElement>(":scope > [role='toolbar']");
      if (!toolbar) return 0;
      return (Number.parseFloat(getComputedStyle(toolbar).top) || 0) + toolbar.offsetHeight + CARET_CLEARANCE;
    };
    const edges = (other: number) => ({ get top() { return coveredTop(); }, left: other, right: other, bottom: other });
    return { threshold: edges(0), margin: edges(5) };
  });
  const [notice, setNotice] = useState<string | null>(null);
  const noticeId = useId();
  const onChangeRef = useRef(onChange);
  const showNoticeRef = useRef<(message: string) => void>(() => undefined);
  const imagesInPasteRef = useRef(false);
  const pasteNoticeRef = useRef("");
  // Parsed once: re-parsing the body on every render (every keystroke) costs
  // milliseconds on long articles. Later outside changes go through the sync effect below.
  const [initial] = useState(() => ({ body: canonicalBody(value), doc: bodyToDoc(value) }));
  /** The serialization of the document currently in the editor. */
  const docBodyRef = useRef(initial.body);
  /** The last value this editor emitted, so its own echo is not mistaken for an outside change. */
  const lastEmittedRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    onChangeRef.current = onChange;
  });

  // The placeholder only shows while editable, so read-only mode needs no different schema.
  const extensions = useMemo(() => [...bodyExtensions({ placeholder: placeholder ?? "Start writing…", linkShortcut: true }), createLinkSelectionExtension()], [placeholder]);

  const editor = useEditor({
    extensions,
    content: initial.doc,
    editable: !readOnly,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelledBy,
        ...(describedBy ? { "aria-describedby": `${describedBy} ${noticeId}` } : { "aria-describedby": noticeId }),
        ...(required ? { "aria-required": "true" } : {}),
        ...(readOnly ? { "aria-readonly": "true" } : {}),
        class: "cms-prose"
      },
      scrollThreshold: scrollEdges.threshold,
      scrollMargin: scrollEdges.margin,
      transformPastedHTML: (html) => {
        imagesInPasteRef.current = /<img[\s>/]/i.test(html);
        pasteNoticeRef.current = pasteNotice(html);
        // Reduce to the supported subset: no images; h1 → h2 and h4–h6 → h3.
        return normalizePastedHtml(html).replace(/<img\b[^>]*>/gi, "").replace(/<(\/?)h1\b/gi, "<$1h2").replace(/<(\/?)h[4-6]\b/gi, "<$1h3");
      },
      transformPastedText: (text) => {
        imagesInPasteRef.current = false;
        pasteNoticeRef.current = "";
        return text;
      },
      handlePaste: (_view, event, slice) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        const hasText = Boolean(event.clipboardData?.getData("text/plain") || event.clipboardData?.getData("text/html"));
        const images = imagesInPasteRef.current || files.some((file) => file.type.startsWith("image/"));
        imagesInPasteRef.current = false;
        const lost = [images && IMAGE_REFUSED_MESSAGE, pasteNoticeRef.current].filter(Boolean).join(" ");
        pasteNoticeRef.current = "";
        if (lost) showNoticeRef.current(lost);
        else if (files.length && !hasText) showNoticeRef.current(FILE_REFUSED_MESSAGE);
        // Nothing left to insert (an image on its own): refuse the paste entirely.
        return (files.length > 0 && !hasText) || (images && slice.content.size === 0);
      },
      handleDrop: (_view, event, slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        const images = imagesInPasteRef.current || files.some((file) => file.type.startsWith("image/"));
        imagesInPasteRef.current = false;
        if (files.length || images) {
          showNoticeRef.current(images ? IMAGE_REFUSED_MESSAGE : FILE_REFUSED_MESSAGE);
          return files.length > 0 || slice.content.size === 0;
        }
        return false;
      }
    },
    onUpdate: ({ editor: current }) => {
      const next = nodeToBody(current.state.doc);
      // Selection-only, empty-paragraph and other no-op edits never reach the record.
      if (next === docBodyRef.current) return;
      docBodyRef.current = next;
      lastEmittedRef.current = next;
      onChangeRef.current(next);
    }
  }, [extensions]);

  useLayoutEffect(() => {
    showNoticeRef.current = (message) => setNotice(message);
  });

  // The link popover anchors to the selection: bring the selection into view
  // first (it may have been scrolled away while reaching for the toolbar), so
  // the popover opens on-screen beside it.
  const changeLinkOpen = useCallback(
    (next: boolean) => {
      if (next && editor && !editor.isDestroyed) {
        const nativeRange = domTextSelection(editor);
        const currentSelection = editor.state.selection;
        const range = nativeRange ?? (currentSelection.empty ? null : { from: currentSelection.from, to: currentSelection.to });
        if (range && (currentSelection.empty || currentSelection.from !== range.from || currentSelection.to !== range.to)) {
          editor.commands.setTextSelection(range);
        }
        editor.view.dispatch(editor.state.tr.setMeta(linkSelectionKey, range));
        if ((globalThis as { __noLinkScroll?: boolean }).__noLinkScroll !== true) editor.commands.scrollIntoView();
      } else if (!next && editor && !editor.isDestroyed) {
        editor.view.dispatch(editor.state.tr.setMeta(linkSelectionKey, null));
      }
      setLinkOpen(next);
    },
    [editor]
  );

  // Mod-K inside the editor (see `bodyExtensions`).
  useEffect(() => {
    const dom = editor && !editor.isDestroyed ? editor.view.dom : null;
    if (!dom) return;
    const open = () => changeLinkOpen(true);
    dom.addEventListener(LINK_SHORTCUT_EVENT, open);
    return () => dom.removeEventListener(LINK_SHORTCUT_EVENT, open);
  }, [changeLinkOpen, editor]);

  // Outside changes (discard, reload, revert to live, a server merge) replace the content without emitting.
  // A layout effect, so no keystroke can land between React committing a value and this check.
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed || value === lastEmittedRef.current) return;
    const next = canonicalBody(value);
    if (next === docBodyRef.current) return;
    docBodyRef.current = next;
    lastEmittedRef.current = null;
    editor.chain().setMeta("addToHistory", false).setContent(bodyToDoc(value), { emitUpdate: false }).run();
  }, [editor, value]);

  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEditable === Boolean(readOnly)) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  // The editor's attributes are set once; an error comes and goes.
  useEffect(() => {
    const dom = editor && !editor.isDestroyed ? editor.view.dom : null;
    if (!dom) return;
    if (errorId) dom.setAttribute("aria-invalid", "true");
    else dom.removeAttribute("aria-invalid");
    dom.setAttribute("aria-describedby", [describedBy, errorId, noticeId].filter(Boolean).join(" "));
  }, [describedBy, editor, errorId, noticeId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div
      className={cn(
        // min-w-0: the touch toolbar is one scrolling row; without it, the row's
        // full width would stretch the field (a grid item) past the viewport.
        "cms-rich-text relative min-w-0 rounded-cms border border-cms-line-strong bg-cms-surface shadow-cms-well transition-colors",
        !readOnly && "has-[.ProseMirror:focus]:border-cms-accent has-[.ProseMirror:focus]:outline-3 has-[.ProseMirror:focus]:outline-solid has-[.ProseMirror:focus]:outline-cms-accent/20",
        readOnly && "border-cms-line"
      )}
      data-compact={compact ? "" : undefined}
      data-readonly={readOnly ? "" : undefined}
      ref={frameRef}
    >
      {editor && !readOnly ? <RichTextToolbar editor={editor} editorId={id} linkOpen={linkOpen} onLinkOpenChange={changeLinkOpen} /> : null}
      <EditorContent editor={editor} />
      <p
        aria-live="polite"
        className={cn("m-0 flex items-start gap-1.5 border-t border-cms-danger-line bg-cms-danger-surface px-3 py-2 text-ui text-cms-text", !notice && "sr-only")}
        id={noticeId}
        role="status"
      >
        {notice ? <><WarningIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-danger" size={12} />{notice}</> : null}
      </p>
    </div>
  );
}
