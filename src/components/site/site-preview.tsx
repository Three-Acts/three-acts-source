import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { ArrowsClockwiseIcon, DatabaseIcon, FileIcon, SpinnerGapIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { useCmsConnection } from "../../cms/backend-context";
import { Button, IconButton, Select, statusGlyphs, statusLabels, Tooltip, type SelectOption } from "../atoms";
import { previewDocument } from "./preview-frame";
import { previewItems, requestPreview, type PreviewItem, type PreviewTarget } from "./preview-document";
import { previewNavigation, type PreviewSelection } from "./preview-navigation";
import { PreviewViewport } from "./preview-viewport";

function pageOption({ path, label, kind, publishStatus }: PreviewItem): SelectOption {
  const cms = kind === "cms";
  const Kind = cms ? DatabaseIcon : FileIcon;
  const Status = publishStatus && statusGlyphs[publishStatus];
  const statusLabel = publishStatus && statusLabels[publishStatus];
  const tone = publishStatus === "draft" ? "text-cms-draft" : publishStatus === "queued_to_publish" ? "text-cms-pending" : "text-cms-text";
  const labelClassName = cms ? "text-cms-connection" : tone;
  return {
    value: path,
    label,
    labelClassName,
    icon: <Kind aria-label={cms ? "CMS item" : "Page"} className={`shrink-0 ${labelClassName}`} role="img" size={14} />,
    trailing: Status && (
      <span aria-label={statusLabel} className={`inline-flex shrink-0 self-center ${tone}`} role="img" title={statusLabel}>
        <Status aria-hidden="true" size={14} />
      </span>
    )
  };
}

export function SitePreview({ features, renderTopBar, target }: {
  features: readonly string[];
  renderTopBar: (controls: ReactNode, devices: ReactNode) => ReactNode;
  target?: PreviewTarget;
}) {
  const { apiFetch, backend, site } = useCmsConnection();
  const siteName = site?.name ?? "Site";
  const isMock = backend.name === "mock";
  const siteUrl = site?.siteUrl;
  const visible = useRef<HTMLIFrameElement>(null);
  const staging = useRef<HTMLIFrameElement>(null);
  const [{ current, incoming, request, queued, failure }, dispatch] = useReducer(previewNavigation, { request: { target } });

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(selection: PreviewSelection) {
      // StrictMode can immediately unmount the first effect. Don’t start two builds.
      await Promise.resolve();
      if (signal.aborted) return;
      const { anchor, navigation, ...payload } = selection;
      const page = isMock
        ? await (await import("../../cms/mock-preview")).requestMockPreview(payload, features, signal, navigation)
        : await requestPreview(apiFetch, payload, signal);
      if (signal.aborted) return;
      const channel = crypto.randomUUID();
      dispatch({
        type: "rendered", request: selection,
        frame: { selection, channel, document: previewDocument(page, channel, siteUrl, anchor), path: page.path, items: previewItems(page) }
      });
    }
    void load(request).catch((error: unknown) => {
      if (!signal.aborted) dispatch({ type: "failed", request, error });
    });
    return () => controller.abort();
  }, [apiFetch, features, isMock, request, siteUrl]);

  useLayoutEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== "null") return;
      const message = event.data;
      if (message?.type === "three-acts:preview-ready" && incoming && message.channel === incoming.channel &&
          event.source === staging.current?.contentWindow) {
        dispatch({ type: "ready", channel: incoming.channel });
        return;
      }
      if (!current || event.source !== visible.current?.contentWindow ||
          message?.type !== "three-acts:preview-link" || message.channel !== current.channel ||
          !current.items.some(item => item.path === message.path) || typeof message.hash !== "string") return;
      dispatch({ type: "open", request: { target, path: message.path, anchor: message.hash, navigation: true } });
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [current, incoming, target]);

  useEffect(() => {
    if (!incoming || !request) return;
    const timer = window.setTimeout(() => dispatch({ type: "failed", request, error: { code: "timeout" } }), 15000);
    return () => window.clearTimeout(timer);
  }, [incoming, request]);

  const options = useMemo(() => current?.items.map(pageOption) ?? [
    { label: failure ? "Page unavailable" : "Loading pages…", value: "", placeholder: true }
  ], [current, failure]);
  const selection = queued ?? request;
  const refresh = () => dispatch({
    type: "open", request: { ...(current?.selection ?? failure?.request ?? { target }), navigation: false }
  });
  const controls = (
    <>
      <Select
        ariaLabel="Preview page"
        className="min-w-0 flex-1"
        compactPopup
        disabled={!current}
        options={options}
        size="sm"
        onValueChange={path => dispatch({ type: "open", request: { target, path, navigation: true } })}
        value={current ? selection?.path ?? current.path : ""}
      />
      <Tooltip content="Refresh preview">
        <IconButton aria-label="Refresh preview" disabled={Boolean(request)} onClick={refresh}>
          <ArrowsClockwiseIcon aria-hidden="true" className={request ? "motion-safe:animate-spin" : undefined} size={14} />
        </IconButton>
      </Tooltip>
    </>
  );
  const overlay = failure ? (
    <section className="absolute top-4 z-20 flex w-95 max-w-[95%] flex-col items-start gap-3 rounded-cms-lg border border-cms-line-strong bg-cms-surface p-4 shadow-lg">
      <div role="alert">
        <h2 className="m-0 flex items-center gap-2 font-medium"><WarningCircleIcon aria-hidden="true" size={15} />{failure.problem.title}</h2>
        <p className="m-0 mt-2 text-cms-muted">{failure.problem.detail}</p>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => dispatch({ type: "open", request: failure.request })}>Try again</Button>
        {failure.problem.home && failure.request.path !== "/" ? (
          <Button onClick={() => dispatch({ type: "open", request: { path: "/" } })}>Preview home page</Button>
        ) : null}
      </div>
      {current && <IconButton className="absolute right-2 top-2" aria-label="Dismiss preview error" onClick={() => dispatch({ type: "dismiss" })}>
        <XIcon aria-hidden="true" size={14} />
      </IconButton>}
    </section>
  ) : request ? (
    <p className={current ? "sr-only" : "absolute m-0 flex items-center gap-2 text-cms-muted"} role="status">
      <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={14} />
      {request.navigation ? "Opening page…" : "Rendering saved drafts…"}
    </p>
  ) : null;

  return (
    <PreviewViewport busy={Boolean(request)} overlay={overlay} renderTopBar={devices => renderTopBar(controls, devices)}>
      {width => [current, incoming].map(frame => frame && (
        <iframe
          aria-hidden={frame === incoming || undefined}
          className={cn("absolute inset-0 size-full border-0 bg-cms-surface", frame === incoming && "pointer-events-none opacity-0")}
          inert={frame === incoming}
          key={frame.channel}
          ref={frame === incoming ? staging : visible}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          srcDoc={frame.document}
          title={`${siteName} at ${width} px`}
        />
      ))}
    </PreviewViewport>
  );
}
