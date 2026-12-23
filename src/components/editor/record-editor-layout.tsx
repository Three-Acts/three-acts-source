import { useEffect, useLayoutEffect, useRef, type ComponentPropsWithRef, type Ref } from "react";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "../../lib/class-names";
import { Bar, ScrollArea, type BarProps } from "../atoms";

/**
 * The editor's frame is independent of its record state. Screens compose only
 * the regions they need; normal DOM props and refs remain available on the
 * semantic parts instead of becoming another configuration API.
 */
type RootProps = Omit<ComponentPropsWithRef<"section">, "ref"> & {
  ref?: ComponentPropsWithRef<"section">["ref"] | NonNullable<ComponentPropsWithRef<"section">["ref"]>[];
};

export function Root({ className, ref, ...props }: RootProps) {
  return useRender({
    defaultTagName: "section",
    ref,
    props: { ...props, className: cn("flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg", className) }
  });
}

/**
 * The editor header (Figma "EditorHeader"), shared by the record editor and
 * every settings-style screen (`SettingsHeader`): a Bar with the heading on
 * the left and the save state, status and actions on the right. Publishes its
 * height to the frame as `--cms-editor-header-h`, so parts that stick beneath
 * it when the whole page scrolls (the formatting toolbar on compact layouts)
 * sit just under it.
 */
export function Header({ className, ref, ...props }: Omit<BarProps, "ref" | "render"> & { ref?: Ref<HTMLElement> }) {
  const local = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const header = local.current;
    const frame = header?.parentElement;
    if (!header || !frame) return;
    const publish = () => frame.style.setProperty("--cms-editor-header-h", `${header.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(header);
    return () => {
      observer.disconnect();
      frame.style.removeProperty("--cms-editor-header-h");
    };
  }, []);
  return <Bar {...props} className={cn("justify-between", className)} ref={ref ? [ref, local] : local} render={<header />} />;
}

/**
 * The scrolling body. Its viewport is a Tab stop with a visible focus ring
 * whenever it overflows, so a long form scrolls by keyboard —
 * PageDown, Space, End, arrows.
 *
 * In the workspace editor (`#record-editor`) below 1024px the whole page
 * scrolls instead (`cms-workspace.tsx`, NARROW_QUERY) and this viewport grows
 * with its content; it must then not be a scroll container at all (Base UI
 * sets `overflow: scroll` inline), or sticky parts inside it — the formatting
 * toolbar — would bind to a box that never scrolls.
 */
type BodyProps = ComponentPropsWithRef<typeof ScrollArea> & { contentClassName?: string };

export function Body({ children, className, contentClassName, viewportClassName, ...props }: BodyProps) {
  const content = useRef<HTMLDivElement>(null);
  // Base UI decides whether the viewport overflows (and so whether it is a Tab
  // stop) when the viewport itself resizes or scrolls — not when its content
  // grows as the editor types. Re-measure then.
  useEffect(() => {
    const element = content.current;
    const viewport = element?.parentElement;
    if (!element || !viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const overflows = viewport.scrollHeight > viewport.clientHeight || viewport.scrollWidth > viewport.clientWidth;
      if (overflows !== (viewport.tabIndex === 0)) viewport.dispatchEvent(new Event("scroll"));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <ScrollArea
      {...props}
      className={cn("min-h-0 flex-1", className)}
      viewportClassName={cn("[overflow-anchor:none] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-cms-accent", viewportClassName)}
    >
      {/* `relative` keeps absolutely positioned sr-only parts of fields (hidden
          inputs, labels) inside the scroll viewport; otherwise they extend the
          workspace's scrollable area and focusing a field scrolls the page. */}
      {/* Toasts sit bottom-right over the page: leave room to scroll the last controls clear of them. */}
      <div className={cn("relative w-full [body:has([data-cms-toast])_&]:pb-44", contentClassName)} ref={content}>{children}</div>
    </ScrollArea>
  );
}

/** The editor footer: a Bar with its line on top. Parts go in `children`, or in `start` and `end`. */
export function Footer(props: BarProps) {
  return <Bar edge="top" render={<footer />} {...props} />;
}

