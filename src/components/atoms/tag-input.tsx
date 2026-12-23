import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Input as BaseInput } from "@base-ui/react/input";
import { XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { addTags, parseTags, serializeTags } from "../../lib/tags";
import { controlFrameClass, focusRing, inputVariants } from "./styles";

type TagInputProps = {
  /** Comma-separated stored value. */
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  /** Keeps the field's frame but locks it, e.g. while a save runs or for someone who can only look. */
  disabled?: boolean;
  required?: boolean;
};

/** How long a refused duplicate keeps its token highlighted and the "Already added" note. */
const DUPLICATE_NOTICE_MS = 2000;

/**
 * Tags as tokens over a plain comma-separated value. Enter or a comma adds
 * the typed tag, Backspace on an empty input removes the last one, and
 * pasting "a, b, c" adds each. Tags are trimmed and de-duplicated
 * case-insensitively; a refused duplicate highlights the token it matches
 * and shows a brief "Already added" note, as well as being announced. The
 * text input is a Base UI Field control, so a surrounding `FormField`
 * labels and describes it.
 */
export function TagInput({ disabled, value, onChange, placeholder = "Add a tag", readOnly, required }: TagInputProps) {
  const tags = parseTags(value);
  const [draft, setDraft] = useState("");
  const [announcement, setAnnouncement] = useState("");
  /** Lower-cased tags a refused entry matched; their tokens highlight briefly. */
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!duplicates.length) return;
    const timer = window.setTimeout(() => setDuplicates([]), DUPLICATE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [duplicates]);

  const commit = (incoming: string[]) => {
    const result = addTags(tags, incoming);
    if (result.added.length) onChange(serializeTags(result.tags));
    setDuplicates(result.duplicates.map((tag) => tag.toLocaleLowerCase()));
    const messages = [
      result.added.length ? `Added ${result.added.join(", ")}.` : "",
      result.duplicates.length ? `${result.duplicates.join(", ")} ${result.duplicates.length === 1 ? "is" : "are"} already added.` : ""
    ].filter(Boolean);
    if (messages.length) setAnnouncement(messages.join(" "));
  };

  // A typed tag isn't part of the value yet: add it before a save, and warn
  // before the page is closed or reloaded with one still pending.
  const addPending = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    addPending.current = () => {
      commit([draft]);
      setDraft("");
    };
  });
  const pending = Boolean(draft.trim()) && !readOnly;
  useEffect(() => {
    if (!pending) return;
    const add = () => flushSync(() => addPending.current());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") add();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      add();
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [pending]);

  const remove = (index: number) => {
    const removed = tags[index];
    onChange(serializeTags(tags.filter((_, tagIndex) => tagIndex !== index)));
    setAnnouncement(`Removed ${removed}.`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and commas belong to the input method while it is composing.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      if (draft.trim()) commit([draft]);
      setDraft("");
    } else if (event.key === "Backspace" && !draft && tags.length) {
      event.preventDefault();
      remove(tags.length - 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (!/[,\n]/.test(text)) return;
    event.preventDefault();
    commit(parseTags(`${draft},${text}`));
    setDraft("");
  };

  if (readOnly) {
    return tags.length ? (
      // TagInput State=Read-only: the tags on a 32 row, no frame.
      <ul aria-label="Tags" className="m-0 flex min-h-control list-none flex-wrap items-center gap-1 p-0">
        {tags.map((tag, index) => <li className="inline-flex h-5.5 items-center rounded-cms-sm bg-cms-raised px-2 text-ui text-cms-muted" key={`${tag}-${index}`}>{tag}</li>)}
      </ul>
    ) : <div className={cn(inputVariants({ tone: "display" }), "min-h-control")}>—</div>;
  }

  return (
    <div
      className={cn(
        inputVariants(),
        controlFrameClass,
        "flex h-auto min-h-control cursor-text flex-wrap items-center gap-1 py-0.5",
        "has-[input:focus-visible]:border-cms-accent has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-solid has-[input:focus-visible]:outline-offset-0",
        disabled && "cursor-not-allowed opacity-50"
      )}
      data-disabled={disabled ? "" : undefined}
      onClick={(event) => {
        // Empty space (around the chips or the entry) focuses the entry; chips keep their clicks.
        if (event.target instanceof Element && !event.target.closest("li, button, input")) inputRef.current?.focus();
      }}
    >
      {tags.length ? (
        <ul aria-label="Tags" className="m-0 flex max-w-full list-none flex-wrap gap-1 p-0">
          {tags.map((tag, index) => (
            <li
              className={cn(
                "inline-flex h-5 pointer-coarse:h-10 max-w-full items-center gap-0.5 rounded-cms-sm border bg-cms-raised pl-2 text-ui text-cms-text transition-colors duration-150",
                duplicates.includes(tag.toLocaleLowerCase()) ? "border-cms-draft" : "border-cms-line-strong"
              )}
              key={`${tag}-${index}`}
            >
              <span className="truncate">{tag}</span>
              <button
                aria-label={`Remove tag ${tag}`}
                disabled={disabled}
                className={cn("grid size-5 pointer-coarse:size-10 shrink-0 place-items-center rounded-cms-sm text-cms-muted transition-colors enabled:hover:bg-cms-action-hover enabled:hover:text-cms-text disabled:cursor-not-allowed", focusRing)}
                onClick={() => {
                  remove(index);
                  inputRef.current?.focus();
                }}
                type="button"
              >
                <XIcon aria-hidden="true" size={11} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {/* The entry and its hint share one flex item, so the hint appearing
          never pushes the entry onto a new line. */}
      <span className="flex min-w-24 flex-1 items-center gap-2">
      <BaseInput
        className="h-5 min-w-0 flex-1 border-0 bg-transparent p-0 text-field text-cms-text outline-none placeholder:text-cms-subtle data-disabled:cursor-not-allowed"
        disabled={disabled}
        enterKeyHint="enter"
        onBlur={() => {
          if (draft.trim()) commit([draft]);
          setDraft("");
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          setDuplicates([]);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        placeholder={tags.length ? "" : placeholder}
        ref={inputRef}
        required={required && !tags.length}
        value={draft}
      />
      {/* Visible twin of the announcement; aria-hidden so it isn't read twice. */}
      {duplicates.length ? (
        <span aria-hidden="true" className="shrink-0 text-ui text-cms-draft">
          Already added
        </span>
      ) : draft.trim() ? (
        // TagInput State=Pending tag: a typed tag isn't one until it's added.
        // Visual only: leaving the field adds it too, so nothing is lost unseen.
        <span aria-hidden="true" className="shrink-0 pr-1 text-ui text-cms-draft">
          Press Enter to add
        </span>
      ) : null}
      </span>
      <span aria-live="polite" className="sr-only" role="status">{announcement}</span>
    </div>
  );
}
