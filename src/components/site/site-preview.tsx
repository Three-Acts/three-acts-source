import { useEffect, useState } from "react";
import { useCmsBackend, useCmsConnection } from "../../cms/backend-context";
import type { PreviewWidth } from "./preview-widths";

/**
 * The site preview the top bar's Preview button shows: the site at the
 * chosen width, centred on the canvas. It frames the site's address; the mock
 * backend, which has no built site, shows a wireframe instead.
 */
export function SitePreview({ path = "/", width }: { path?: string; width: PreviewWidth }) {
  const backend = useCmsBackend();
  const { site } = useCmsConnection();
  const siteName = site?.name ?? "Site";
  const [mockDocument, setMockDocument] = useState<string | null>(null);
  const isMock = backend.name === "mock";

  useEffect(() => {
    if (!isMock) return;
    let active = true;
    void import("../../cms/mock-preview").then(({ mockPreviewDocument }) => {
      if (active) setMockDocument(mockPreviewDocument(siteName));
    });
    return () => {
      active = false;
    };
  }, [isMock, siteName]);

  const address = site?.siteUrl ? new URL(path, site.siteUrl).toString() : null;

  return (
    <main aria-label="Site preview" className="flex min-h-0 min-w-0 flex-1 justify-center overflow-auto bg-cms-bg">
      {isMock || address ? (
        <iframe
          className="h-full shrink-0 border-x border-cms-line-strong bg-cms-surface"
          src={isMock ? undefined : address ?? undefined}
          srcDoc={isMock ? mockDocument ?? "" : undefined}
          style={{ width: width.width }}
          title={`${siteName} at ${width.width} px`}
        />
      ) : (
        <p className="m-0 self-center text-ui text-cms-subtle">This site has no address yet, so there’s nothing to preview.</p>
      )}
    </main>
  );
}
