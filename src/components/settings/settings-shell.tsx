import type { ReactNode } from "react";
import { Button } from "../atoms";
import { SettingsHeader } from "../editor/settings-header";

/** A settings page's frame. `header` replaces the plain title row (the publish header renders the title itself). */
export function SettingsShell({ children, header, title }: { children: ReactNode; header?: ReactNode; title: string }) {
  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg">
      {header ?? <SettingsHeader title={title} />}
      {children}
    </section>
  );
}

/** In place of a page's fields until its settings load, or when they don't. `name` starts the sentence: "Site settings". */
export function SettingsLoadState({ failed, name, onRetry }: { failed: boolean; name: string; onRetry: () => void }) {
  if (!failed) {
    return (
      <div aria-busy="true" className="grid flex-1 place-items-center p-8 text-center">
        <p className="m-0 text-ui text-cms-subtle">Loading {name.toLowerCase()}…</p>
      </div>
    );
  }
  return (
    <div className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center text-ui text-cms-muted" role="alert">
      {name} couldn’t be loaded.
      <Button onClick={onRetry}>Try again</Button>
    </div>
  );
}
