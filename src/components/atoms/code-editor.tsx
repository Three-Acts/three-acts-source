import { useMemo } from "react";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { cn } from "../../lib/class-names";
import { closeSvg } from "../../lib/phosphor-static";
import { jsonLdCompletions } from "./json-ld";
import { controlFrameClass } from "./styles";

const jsonLanguage = json();
const schemaExtensions = [
  jsonLanguage.language.data.of({ autocomplete: jsonLdCompletions }),
  EditorView.clipboardInputFilter.of((text, state) => {
    const { from, to } = state.selection.main;
    if (from !== 0 || to !== state.doc.length || !/^\s*(?:\[|\{)/.test(text)) return text;
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
  })
];
const editorTheme = EditorView.theme({
  "&": { backgroundColor: "var(--color-cms-surface)", color: "var(--color-cms-text)" },
  "&.cm-focused": { outline: "none" },
  // Figma CodeEditor: 20px lines, content padded 4/8, the editor as tall as
  // its code from 96 (empty, as on the New screen) up to the max height.
  ".cm-scroller": { fontFamily: "var(--font-mono)", fontSize: "var(--text-field)", lineHeight: "20px", minHeight: "96px" },
  ".cm-content": { padding: "4px 0", caretColor: "var(--color-cms-text)" },
  ".cm-line": { padding: "0 8px" },
  // A 36px gutter of line numbers on the editor's own surface.
  ".cm-gutters": { height: "auto", alignSelf: "stretch", backgroundColor: "var(--color-cms-surface)", color: "var(--color-cms-subtle)", borderRight: "1px solid var(--color-cms-line)" },
  ".cm-gutter": { paddingBlock: "4px" },
  ".cm-gutter.cm-lineNumbers": { minWidth: "36px" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 7px 0 6px", textAlign: "right" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--color-cms-text)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--color-cms-accent-press)" },
  ".cm-searchMatch": { backgroundColor: "var(--color-cms-raised)", outline: "1px solid var(--color-cms-pending)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--color-cms-accent-press)", outlineColor: "var(--color-cms-accent)" },
  ".cm-foldPlaceholder": { border: "1px solid var(--color-cms-line-strong)", borderRadius: "var(--radius-cms)", backgroundColor: "var(--color-cms-raised)", color: "var(--color-cms-muted)" },
  ".cm-panels": { backgroundColor: "var(--color-cms-bg)", color: "var(--color-cms-text)", fontFamily: "var(--font-sans)", fontSize: "var(--text-ui)", borderColor: "var(--color-cms-line-strong)" },
  ".cm-tooltip-autocomplete": { border: "1px solid var(--color-cms-line-strong)", background: "var(--color-cms-surface)", color: "var(--color-cms-text)" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "var(--color-cms-accent-press)", color: "var(--color-cms-text)" },
  ".cm-panel.cm-search": { padding: "8px 28px 8px 8px", lineHeight: "24px" },
  ".cm-textfield": { border: "1px solid var(--color-cms-line-strong)", borderRadius: "var(--radius-cms)", backgroundColor: "var(--color-cms-surface)", color: "var(--color-cms-text)", fontFamily: "var(--font-mono)", fontSize: "var(--text-field)", padding: "3px 6px" },
  ".cm-button": { border: "1px solid var(--color-cms-action-line)", borderRadius: "var(--radius-cms)", backgroundImage: "none", backgroundColor: "var(--color-cms-action-bg)", color: "var(--color-cms-text)", fontSize: "var(--text-ui)", fontFamily: "var(--font-sans)", padding: "3px 6px", minHeight: "24px" },
  ".cm-button:hover": { backgroundColor: "var(--color-cms-action-hover)" },
  ".cm-search label": { color: "var(--color-cms-muted)" },
  ".cm-search input[type=checkbox]": { accentColor: "var(--color-cms-accent)", verticalAlign: "middle" },
  ".cm-search [name=close]": { width: "24px", height: "24px", fontSize: "0", color: "var(--color-cms-muted)", display: "grid", placeItems: "center" },
  ".cm-search [name=close]::before": { content: "''", display: "block", width: "12px", height: "12px", backgroundColor: "currentColor", maskImage: `url("data:image/svg+xml,${encodeURIComponent(closeSvg)}")`, maskSize: "contain" }
}, { dark: true });

// CodeEditor State=Read-only: the editor on the darker background; the gutter
// keeps the surface. `&.cm-editor` outranks the base theme's `&` either way round.
const readOnlyTheme = EditorView.theme({ "&.cm-editor": { backgroundColor: "var(--color-cms-bg)" } });

const cmsTheme = [editorTheme, syntaxHighlighting(HighlightStyle.define([
  { tag: tags.propertyName, color: "var(--color-cms-pending)" },
  { tag: [tags.brace, tags.squareBracket], color: "var(--color-cms-connection)" },
  { tag: tags.separator, color: "var(--color-cms-muted)" },
  { tag: tags.string, color: "var(--color-cms-success)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--color-cms-draft)" },
  { tag: tags.invalid, color: "var(--color-cms-danger)" }
]))];

type CodeEditorProps = {
  id: string;
  labelledBy: string;
  describedBy?: string;
  value: string;
  onChange: (value: string) => void;
  jsonLd?: boolean;
  invalid?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  required?: boolean;
};

export function CodeEditor({ id, labelledBy, describedBy, value, onChange, readOnly = false, required, jsonLd, invalid, placeholder }: CodeEditorProps) {
  const basicSetup = useMemo(() => ({ autocompletion: Boolean(jsonLd && !readOnly), tabSize: 2, foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }), [jsonLd, readOnly]);
  const extensions = useMemo(() => [
    jsonLanguage,
    ...(jsonLd && !readOnly ? schemaExtensions : []),
    EditorView.lineWrapping,
    ...(readOnly ? [readOnlyTheme] : []),
    EditorView.contentAttributes.of({
      id,
      role: "textbox",
      tabindex: "0",
      "aria-multiline": "true",
      "aria-labelledby": labelledBy,
      ...(describedBy ? { "aria-describedby": describedBy } : {}),
      "aria-invalid": String(Boolean(invalid)),
      "aria-readonly": String(readOnly),
      "aria-required": String(Boolean(required))
    })
  ], [id, labelledBy, describedBy, readOnly, required, invalid, jsonLd]);

  return (
    <div className={cn(controlFrameClass, "min-w-0 overflow-hidden rounded-cms border border-cms-line-strong shadow-cms-well focus-within:border-cms-accent focus-within:outline-3 focus-within:outline-solid focus-within:outline-cms-accent/20", invalid && "border-cms-danger focus-within:border-cms-danger")}>
      <CodeMirror
        basicSetup={basicSetup}
        editable={!readOnly}
        extensions={extensions}
        indentWithTab={Boolean(jsonLd && !readOnly)}
        maxHeight="360px"
        onChange={onChange}
        placeholder={readOnly ? "No value" : placeholder}
        readOnly={readOnly}
        theme={cmsTheme}
        value={value}
      />
    </div>
  );
}
