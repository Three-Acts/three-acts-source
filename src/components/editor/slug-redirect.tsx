import { useEffect, useRef, useState } from "react";
import { CheckIcon, WarningIcon } from "@phosphor-icons/react";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { matchingRedirects, requestSlugRedirect, slugPaths, type SlugChange } from "../../cms/slug-redirect";
import type { CmsRecord } from "../../cms/types";
import { Button, focusRing } from "../atoms";

type Props = SlugChange & { prefix: string; saved: boolean };

/** Mounted only while a routed record's slug differs from its live snapshot. */
export function SlugRedirect({ prefix, saved, ...change }: Props) {
  const { backend, apiFetch } = useCmsConnection();
  const [rules, setRules] = useState<CmsRecord[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const summary = useRef<HTMLDivElement>(null);
  const paths = slugPaths(prefix, change);
  const source = prefix.replace(/^(?:https?:\/\/)?[^/]+/i, "") + change.liveSlug;

  useEffect(() => {
    let current = true;
    const path = source.slice(1);
    // A failed lookup can be retried safely by creating the rule. The server
    // checks for conflicting paths and treats the same request as idempotent.
    void backend.data.listRecords("redirect-rules", { search: path }).then(
      result => { if (current) setRules(matchingRedirects(result.records, path)); },
      () => { if (current) setRules([]); }
    );
    return () => { current = false; };
  }, [backend, source]);

  const existing = rules?.[0];
  const linked = existing && rules?.length === 1 && existing.values.ruleId === paths?.ruleId && existing.values.statusCode === "301";
  const created = linked && existing.values.targetUrl === paths?.targetUrl;
  const conflict = existing && !linked;

  async function create(button: HTMLButtonElement) {
    setSaving(true);
    setError("");
    try {
      const request = { ...change, replaceModifiedAt: existing?.modifiedAt };
      const rule = backend.name === "mock"
        ? await (await import("../../cms/mock-adapter")).createMockSlugRedirect(request)
        : await requestSlugRedirect(apiFetch, request);
      if (document.activeElement === button) summary.current?.focus({ preventScroll: true });
      setRules([rule]);
    } catch (cause) {
      setError(describeCmsError(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-cms border border-cms-line-strong bg-cms-raised px-2.5 py-2 text-ui text-cms-text">
      <div className={`flex min-w-0 flex-1 basis-64 items-start gap-2 ${focusRing}`} ref={summary} role="status" tabIndex={-1}>
        {created
          ? <CheckIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-success" size={13} />
          : <WarningIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-draft" size={13} />}
        <p className="m-0 min-w-0 wrap-anywhere">
          {created ? <>301 redirect saved in Settings → Redirects. Publishing will redirect <span className="font-mono">{source}</span> to <span className="font-mono">{paths?.targetUrl}</span>.</> : (
            <>This is live at <span className="font-mono">{source}</span>. {conflict
              ? "This path already has a rule. Review it in Settings → Redirects."
              : !paths ? "Enter a valid slug to create a redirect."
                : existing ? "Update the existing 301 redirect to use the new slug."
                  : "Publishing the new slug will break existing links unless you add a redirect."}</>
          )}
        </p>
      </div>
      {!created && !conflict && paths && (
        <Button
          aria-disabled={saving || undefined}
          disabled={!saved || !rules}
          onClick={event => { if (!saving) void create(event.currentTarget); }}
        >
          {saving ? "Saving…" : existing ? "Update 301 redirect" : "Create 301 redirect"}
        </Button>
      )}
      {error && <p className="m-0 w-full wrap-anywhere text-cms-danger" role="alert">{error}</p>}
    </div>
  );
}
