import { Extension, Mark, Node, markInputRule, markPasteRule, mergeAttributes, wrappingInputRule, type AnyExtension, type InputRuleFinder, type PasteRuleFinder } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { isSafeHref } from "@three-acts/sdk/content";

/*
 * The editor schema is exactly the body format: paragraphs with hard
 * breaks, h2/h3, bulleted and numbered lists of single paragraphs, quotes
 * of paragraphs, and bold / italic / code / link marks. Everything else
 * StarterKit offers (code blocks, strike, underline, rules, other heading
 * levels, nested lists) is left out, so pasted content can only ever be
 * reduced to what the site can render.
 *
 * Bold, italic and code are defined here rather than taken from StarterKit
 * because the format differs from TipTap's defaults: `_` is always literal
 * (no `_italic_`/`__bold__` shortcuts), and code may carry bold, italic or
 * a link like any other text.
 */

// The `*`-only Markdown shortcuts from TipTap's Bold and Italic marks.
const boldInput = /(?:^|\s)(\*\*(?!\s+\*\*)((?:[^*]+))\*\*(?!\s+\*\*))$/;
const boldPaste = /(?:^|\s)(\*\*(?!\s+\*\*)((?:[^*]+))\*\*(?!\s+\*\*))/g;
const italicInput = /(?:^|\s)(\*(?!\s+\*)((?:[^*]+))\*(?!\s+\*))$/;
const italicPaste = /(?:^|\s)(\*(?!\s+\*)((?:[^*]+))\*(?!\s+\*))/g;

// TipTap's code finders: never consume the character before the opening backtick.
const codeInput: InputRuleFinder = (text) => {
  const match = /`([^`]+)`(?!`)$/.exec(text);
  if (!match || (match.index > 0 && text[match.index - 1] === "`")) return null;
  return { index: match.index, text: match[0], replaceWith: match[1] };
};
const codePaste: PasteRuleFinder = (text) => {
  const matches = [];
  const pattern = /`([^`]+)`(?!`)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > 0 && text[match.index - 1] === "`") continue;
    matches.push({ index: match.index, text: match[0], replaceWith: match[1] });
  }
  return matches;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    bodyMarks: {
      toggleBold: () => ReturnType;
      toggleItalic: () => ReturnType;
      toggleCode: () => ReturnType;
    };
    bodyQuote: {
      toggleBlockquote: () => ReturnType;
    };
  }
}

const Bold = Mark.create({
  name: "bold",
  parseHTML() {
    return [
      { tag: "strong" },
      { tag: "b", getAttrs: (node) => (node as HTMLElement).style.fontWeight !== "normal" && null },
      { style: "font-weight=400", clearMark: (mark) => mark.type.name === this.name },
      { style: "font-weight", getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value as string) && null }
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["strong", mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return { toggleBold: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    return { "Mod-b": () => this.editor.commands.toggleBold(), "Mod-B": () => this.editor.commands.toggleBold() };
  },
  addInputRules() {
    return [markInputRule({ find: boldInput, type: this.type })];
  },
  addPasteRules() {
    return [markPasteRule({ find: boldPaste, type: this.type })];
  }
});

const Italic = Mark.create({
  name: "italic",
  parseHTML() {
    return [
      { tag: "em" },
      { tag: "i", getAttrs: (node) => (node as HTMLElement).style.fontStyle !== "normal" && null },
      { style: "font-style=normal", clearMark: (mark) => mark.type.name === this.name },
      { style: "font-style=italic" }
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["em", mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return { toggleItalic: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    return { "Mod-i": () => this.editor.commands.toggleItalic(), "Mod-I": () => this.editor.commands.toggleItalic() };
  },
  addInputRules() {
    return [markInputRule({ find: italicInput, type: this.type })];
  },
  addPasteRules() {
    return [markPasteRule({ find: italicPaste, type: this.type })];
  }
});

const Code = Mark.create({
  name: "code",
  code: true,
  exitable: true,
  parseHTML() {
    return [{ tag: "code" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["code", mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return { toggleCode: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    return { "Mod-e": () => this.editor.commands.toggleCode() };
  },
  addInputRules() {
    return [markInputRule({ find: codeInput, type: this.type })];
  },
  addPasteRules() {
    return [markPasteRule({ find: codePaste, type: this.type })];
  }
});

/** One paragraph per item: the format has no nested lists, so Tab is left to move focus. */
const ListItem = Node.create({
  name: "listItem",
  content: "paragraph",
  defining: true,
  parseHTML() {
    return [{ tag: "li" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["li", mergeAttributes(HTMLAttributes), 0];
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      "Shift-Tab": () => this.editor.commands.liftListItem(this.name)
    };
  }
});

/** Quotes hold paragraphs only (no headings, lists or nested quotes). */
const Blockquote = Node.create({
  name: "blockquote",
  group: "block",
  content: "paragraph+",
  defining: true,
  parseHTML() {
    return [{ tag: "blockquote" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["blockquote", mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return { toggleBlockquote: () => ({ commands }) => commands.toggleWrap(this.name) };
  },
  addKeyboardShortcuts() {
    return { "Mod-Shift-b": () => this.editor.commands.toggleBlockquote() };
  },
  addInputRules() {
    return [wrappingInputRule({ find: /^\s*>\s$/, type: this.type })];
  }
});

type StarterExtension = typeof StarterKit;

/**
 * Only "1. " starts a numbered list: the format always numbers from 1, so
 * "2024. " typed or pasted as text stays text rather than losing its number.
 */
const StarterKitKeepingNumbers: StarterExtension = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) => extension.name !== "orderedList" ? extension : (extension as Node).extend({
      addInputRules() {
        return [wrappingInputRule({ find: /^1\.\s$/, type: this.type, joinPredicate: () => false })];
      },
      addProseMirrorPlugins() {
        return (this.parent?.() ?? []).map((plugin) => new Plugin({
          props: {
            // TipTap turns pasted plain text into a list from any number or letter.
            handlePaste: (view, event, slice) => /^\s*1[.)]\s/.test(event.clipboardData?.getData("text/plain") ?? "") &&
              Boolean(plugin.props.handlePaste?.call(plugin, view, event, slice))
          }
        }));
      }
    }));
  }
});

/** Headings and list items are single lines in the format: a soft break there starts a new block instead. */
const SingleLineBlocks = Extension.create({
  name: "singleLineBlocks",
  priority: 1000,
  addKeyboardShortcuts() {
    const handle = () => {
      if (this.editor.isActive("listItem")) return this.editor.commands.splitListItem("listItem");
      if (this.editor.isActive("heading")) return this.editor.commands.splitBlock();
      return false;
    };
    return { "Shift-Enter": handle, "Mod-Enter": handle };
  }
});

/** Stands in for hard breaks when reading text before the cursor. */
const LEAF = String.fromCharCode(0xfffc);
const URL_OR_PATH = /(?:^|\s|\uFFFC)((?:https?:\/\/[^\s)]+)|(?:\/(?:shop|blog)\/[a-zA-Z0-9\-/_]+))(\s)$/;

/**
 * Links a bare URL or `/shop/…`, `/blog/…` path when a space is typed after
 * it — the same autolinks the site applies — so what editors see matches
 * what ships. Trailing punctuation stays outside the link.
 */
const BodyAutolink = Extension.create({
  name: "bodyAutolink",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("bodyAutolink"),
        appendTransaction: (transactions, _oldState, state) => {
          const typed = transactions.some((transaction) => transaction.docChanged && !transaction.getMeta("preventAutolink") && !transaction.getMeta("uiEvent"));
          const linkType = state.schema.marks.link;
          const { selection } = state;
          if (!typed || !linkType || !selection.empty || selection.$from.parent.type.spec.code) return null;

          const $from = selection.$from;
          const before = $from.parent.textBetween(0, $from.parentOffset, undefined, LEAF);
          const match = URL_OR_PATH.exec(before);
          if (!match) return null;

          const href = match[1].replace(/[.,;:!?'"]+$/, "");
          const end = $from.pos - match[2].length - (match[1].length - href.length);
          const start = end - href.length;
          if (!isSafeHref(href) || state.doc.rangeHasMark(start, end, linkType) || state.doc.rangeHasMark(start, end, state.schema.marks.code)) return null;
          return state.tr.addMark(start, end, linkType.create({ href }));
        }
      })
    ];
  }
});

/** Dispatched (bubbling) on the editor element for Mod-K; the editor UI opens its link popover. */
export const LINK_SHORTCUT_EVENT = "cms-link-shortcut";

type BodyExtensionOptions = {
  placeholder?: string;
  /** Handle Mod-K by dispatching `LINK_SHORTCUT_EVENT` (when false, Mod-K does nothing). */
  linkShortcut?: boolean;
};

/** The extension set; also used by the converter tests to validate JSON against the real schema. */
export function bodyExtensions({ placeholder, linkShortcut }: BodyExtensionOptions = {}): AnyExtension[] {
  return [
    StarterKitKeepingNumbers.configure({
      blockquote: false,
      bold: false,
      italic: false,
      code: false,
      listItem: false,
      codeBlock: false,
      strike: false,
      underline: false,
      horizontalRule: false,
      trailingNode: false,
      heading: { levels: [2, 3] },
      link: {
        autolink: false,
        openOnClick: false,
        linkOnPaste: true,
        markdownLinks: true,
        isAllowedUri: (url) => isSafeHref(url),
        HTMLAttributes: { target: null, rel: null, class: null }
      }
    }),
    Bold,
    Italic,
    Code,
    ListItem,
    Blockquote,
    SingleLineBlocks,
    BodyAutolink,
    Extension.create({
      name: "linkShortcut",
      addKeyboardShortcuts() {
        return {
          "Mod-k": () => {
            if (!linkShortcut || !this.editor.isEditable) return false;
            this.editor.view.dom.dispatchEvent(new CustomEvent(LINK_SHORTCUT_EVENT, { bubbles: true }));
            return true;
          }
        };
      }
    }),
    ...(placeholder ? [Placeholder.configure({ placeholder })] : [])
  ];
}
