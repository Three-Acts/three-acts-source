import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import { Bar, Button, ScrollArea } from "../atoms";

type EditorScreenProps = {
  title: string;
  submitLabel: string;
  /** A save is on its way. */
  busy: boolean;
  canSubmit: boolean;
  onCancel: () => void;
  /** Saves, or returns false when something on the screen needs fixing first. */
  onSubmit: () => boolean;
  /** Shown in place of the details and the preview, while they load or when they can't. */
  status?: ReactNode;
  children: ReactNode;
  preview: ReactNode;
};

const paneTitle = "m-0 text-ui font-semibold text-cms-text";

/** Making or changing a collection or a form: its details beside a preview, in place of the list. */
export function EditorScreen({ busy, canSubmit, children, onCancel, onSubmit, preview, status, submitLabel, title }: EditorScreenProps) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // A new one starts in its name. Otherwise the screen says what it is first.
  useEffect(() => {
    if (!heading.current?.closest("section")?.contains(document.activeElement)) heading.current?.focus();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !canSubmit || onSubmit()) return;
    requestAnimationFrame(() => {
      const problem = form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid] input, input[data-invalid]") ??
        form.current?.querySelector<HTMLElement>("[data-field-error]")?.closest("[role=group]")?.querySelector<HTMLElement>("input");
      problem?.focus();
      problem?.scrollIntoView({ block: "nearest" });
    });
  }

  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Bar
        end={<>
          <Button disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button disabled={busy || !canSubmit} form={id} type="submit" variant="primary">{busy ? "Saving…" : submitLabel}</Button>
        </>}
        render={<header />}
        start={<h1 className="m-0 min-w-0 truncate text-ui-lg font-semibold text-cms-text outline-none" ref={heading} tabIndex={-1}>{title}</h1>}
      />
      {status ? <div className="p-3">{status}</div> : <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col border-r border-cms-line-strong">
          <Bar start={<h2 className={paneTitle}>Details</h2>} />
          <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName="min-h-0 flex-1">
            <form aria-busy={busy || undefined} className="p-3" id={id} noValidate onSubmit={submit} ref={form}>{children}</form>
          </ScrollArea>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <Bar start={<h2 className={paneTitle}>Preview</h2>} />
          <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName="min-h-0 flex-1">
            {/* Shown, not used: nothing in it takes focus or a click. */}
            <div inert>{preview}</div>
          </ScrollArea>
        </div>
      </div>}
    </section>
  );
}
