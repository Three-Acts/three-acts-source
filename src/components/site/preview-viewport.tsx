import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { CheckIcon, DeviceRotateIcon, DotsThreeIcon } from "@phosphor-icons/react";
import { Menu } from "@base-ui/react/menu";
import { cn } from "../../lib/class-names";
import { DashboardIcon } from "../dashboard/dashboard-icon";
import {
  focusRing, IconButton, menuItemClass, menuLabelClass, MenuPopup, SegmentedControl,
  SegmentedControlItem, segmentActiveClass, segmentItemClass, Tooltip
} from "../atoms";
import {
  constrainWidth, OTHER_DEVICES, PREVIEW_DEVICES, previewSize,
  type PreviewDevice, type ResponsiveDevice, type WidthChoice
} from "./preview-widths";

type WidthControl = {
  min: number;
  max: number;
  width: number;
  onResize: (value: number) => void;
};

function WidthInput({ width, min, max, onResize }: WidthControl) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Tooltip content={`${min}–${max} px`}>
      <label className="flex h-7 items-center gap-1 rounded-cms px-1.5 text-cms-muted tabular-nums hover:bg-cms-surface focus-within:bg-cms-surface focus-within:ring-1 focus-within:ring-cms-accent">
        <input
          aria-label="Preview width in pixels"
          className="w-[4.5ch] bg-transparent text-right text-cms-text outline-none"
          inputMode="numeric"
          onBlur={() => {
            if (text) onResize(Number(text));
            setText(null);
          }}
          onChange={(event) => setText(event.target.value.replace(/\D/g, "").slice(0, 5))}
          onFocus={(event) => event.target.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setText(null);
              event.preventDefault();
              event.stopPropagation();
            }
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              const next = Number(text || width) + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1);
              setText(null);
              onResize(next);
            }
          }}
          value={text ?? String(width)}
        />
        px
      </label>
    </Tooltip>
  );
}

function ResizeHandle({ side, width, min, max, onResize, inset }: WidthControl & { side: "left" | "right"; inset: number }) {
  const [drag, setDrag] = useState<{ pointerId: number; x: number; width: number; edge: number } | null>(null);
  return (
    <>
      {/* The pointer can cross the sandbox before the first captured move. */}
      {drag && <div className="fixed inset-0 z-10 cursor-ew-resize" aria-hidden="true" />}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Resize preview from ${side}`}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels`}
        className={cn("group absolute top-1/2 z-10 flex h-20 w-6 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center rounded-cms select-none", focusRing)}
        style={{ [side]: -inset }}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const canvas = event.currentTarget.closest("main")!.getBoundingClientRect();
          setDrag({ pointerId: event.pointerId, x: event.clientX, width, edge: canvas[side] });
        }}
        onPointerMove={(event) => {
          if (!drag || event.pointerId !== drag.pointerId) return;
          // The grips sit outside the frame. Snap the last few pixels to the
          // canvas edge so a desktop drag can always reach the full width.
          const direction = side === "left" ? -1 : 1;
          const atEdge = (drag.edge - event.clientX) * direction <= 4;
          onResize(atEdge ? max : drag.width + (event.clientX - drag.x) * direction * 2);
        }}
        onLostPointerCapture={() => setDrag(null)}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          const widths: Record<string, number> = {
            ArrowLeft: width - step, ArrowDown: width - step,
            ArrowRight: width + step, ArrowUp: width + step, Home: min, End: max
          };
          if (!Object.hasOwn(widths, event.key)) return;
          event.preventDefault();
          onResize(widths[event.key]);
        }}
      >
        <span className="grid h-12 w-3.5 place-items-center rounded-full border border-cms-line-strong bg-cms-surface text-cms-subtle shadow-sm group-hover:bg-cms-raised group-hover:text-cms-text group-active:border-cms-accent group-active:bg-cms-accent group-active:text-white">
          <span className="h-5 w-1 border-x" />
        </span>
      </div>
    </>
  );
}

function DevicePicker({ device, onChange, widthOf }: {
  device: PreviewDevice;
  onChange: (value: PreviewDevice) => void;
  widthOf: (option: ResponsiveDevice) => number;
}) {
  const fixed = "height" in device;
  return (
    <SegmentedControl aria-label="Preview width" onValueChange={id => {
      const next = PREVIEW_DEVICES.find(option => option.id === id);
      if (next) onChange(next);
    }} value={fixed ? null : device.id}>
      {PREVIEW_DEVICES.map(option => (
        <SegmentedControlItem icon={<DashboardIcon name={option.icon} />} key={option.id} label={`${option.label}, ${widthOf(option)} px`} value={option.id} />
      ))}
      <Menu.Root>
        <Tooltip content="Other devices">
          <Menu.Trigger aria-label="Other devices" className={cn(segmentItemClass, fixed && segmentActiveClass, "data-popup-open:text-cms-text")}>
            <DotsThreeIcon aria-hidden="true" size={14} />
          </Menu.Trigger>
        </Tooltip>
        <MenuPopup align="start" className="w-64" sideOffset={6}>
          <div className={menuLabelClass}>Device presets</div>
          <Menu.RadioGroup onValueChange={(id: string) => {
            const next = OTHER_DEVICES.find(option => option.id === id);
            if (next) onChange(next);
          }} value={device.id}>
            {OTHER_DEVICES.map(option => (
              <Menu.RadioItem className={menuItemClass} closeOnClick key={option.id} value={option.id}>
                <span className="grid size-3.5 place-items-center">
                  <Menu.RadioItemIndicator className="text-cms-accent"><CheckIcon aria-hidden="true" size={13} /></Menu.RadioItemIndicator>
                </span>
                {option.label}
                <span className="ml-auto text-cms-muted tabular-nums">{option.width} × {option.height}</span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </MenuPopup>
      </Menu.Root>
    </SegmentedControl>
  );
}

/** Device changes only resize the same sandbox. Keep drag updates local to the canvas. */
export function PreviewViewport({ canvas, children, renderTopBar, overlay, busy }: {
  canvas: RefObject<HTMLElement | null>;
  children: (width: number) => ReactNode;
  renderTopBar: (devices: ReactNode) => ReactNode;
  overlay?: ReactNode;
  busy: boolean;
}) {
  const [area, setArea] = useState({ width: 1280, height: 720 });
  const [device, setDevice] = useState<PreviewDevice>(PREVIEW_DEVICES[0]);
  const [widths, setWidths] = useState<Partial<Record<ResponsiveDevice["id"], WidthChoice>>>({});
  const [rotated, setRotated] = useState(false);
  useLayoutEffect(() => {
    const element = canvas.current!;
    function measure() {
      setArea({ width: element.clientWidth, height: element.clientHeight });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [canvas]);

  const { width, height, scale, bounds } = previewSize(device, area, "min" in device ? widths[device.id] : undefined, rotated);
  const onResize = (value: number) => {
    if (!bounds || !("min" in device)) return;
    const next = device.id === "desktop" && value >= bounds.max ? "fit" : constrainWidth(value, bounds);
    setWidths(previous => previous[device.id] === next ? previous : { ...previous, [device.id]: next });
  };
  const controls = (
    <div className="flex items-center gap-2 whitespace-nowrap">
      <DevicePicker
        device={device}
        onChange={next => { setDevice(next); setRotated(false); }}
        widthOf={option => previewSize(option, area, widths[option.id]).width}
      />
      {bounds ? <WidthInput key={device.id} width={width} {...bounds} onResize={onResize} /> : (
        <>
          <span className="text-cms-muted tabular-nums">{width} × {height} px</span>
          <Tooltip content="Rotate device">
            <IconButton aria-label="Rotate device" className="bg-transparent shadow-none" onClick={() => setRotated(value => !value)}>
              <DeviceRotateIcon aria-hidden="true" size={15} />
            </IconButton>
          </Tooltip>
        </>
      )}
      {scale < 1 && <span className="text-cms-subtle tabular-nums">{Math.round(scale * 100)}%</span>}
    </div>
  );
  return (
    <>
      {renderTopBar(controls)}
      <main aria-busy={busy} aria-label="Site preview" className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-cms-bg" ref={canvas} tabIndex={-1}>
        <div className="relative shrink-0" style={{ width: width * scale, height: height * scale }}>
          <div className="absolute left-0 top-0 origin-top-left shadow-[0_0_0_1px_var(--color-cms-line-strong)]" style={{ width, height, transform: scale < 1 ? `scale(${scale})` : undefined }}>
            {children(width)}
          </div>
          {bounds && bounds.min < bounds.max && (["left", "right"] as const).map(side => (
            <ResizeHandle key={side} side={side} width={width} {...bounds} onResize={onResize} inset={Math.min(28, (area.width - width) / 2)} />
          ))}
        </div>
        {overlay}
      </main>
    </>
  );
}
