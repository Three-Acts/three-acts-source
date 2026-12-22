import type { DashboardIconName } from "../dashboard/dashboard-icon";

export type ResponsiveDevice = {
  id: "desktop" | "tablet" | "mobile";
  label: string;
  icon: DashboardIconName;
  width: number;
  min: number;
  max: number;
};

export const PREVIEW_DEVICES: ResponsiveDevice[] = [
  { id: "desktop", label: "Desktop", icon: "laptop", width: 1280, min: 1024, max: Infinity },
  { id: "tablet", label: "Tablet", icon: "device-tablet", width: 768, min: 768, max: 1023 },
  { id: "mobile", label: "Mobile", icon: "device-mobile", width: 390, min: 320, max: 767 }
];

// Representative CSS viewports, independent of hardware pixel density.
export const OTHER_DEVICES = [
  { id: "cover", label: "Foldable · Cover", width: 344, height: 882 },
  { id: "fold", label: "Foldable · Open", width: 884, height: 1104 },
  { id: "flip", label: "Flip", width: 360, height: 880 },
  { id: "duo", label: "Duo · Open", width: 1114, height: 720 }
];

export type PreviewDevice = ResponsiveDevice | typeof OTHER_DEVICES[number];
export type PreviewSize = { width: number; height: number };
export type WidthChoice = number | "fit";

export function widthBounds(device: ResponsiveDevice, available: number) {
  return { min: device.min, max: Math.max(device.min, Math.min(device.max, Math.floor(available))) };
}

export function constrainWidth(value: number, { min, max }: { min: number; max: number }) {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function previewSize(device: PreviewDevice, area: PreviewSize, choice?: WidthChoice, rotated = false) {
  if ("height" in device) {
    const width = rotated ? device.height : device.width;
    const height = rotated ? device.width : device.height;
    const scale = Math.min(1, Math.max(1, area.width - 32) / width, Math.max(1, area.height - 32) / height);
    return { width, height, scale };
  }
  const bounds = widthBounds(device, area.width);
  const width = constrainWidth(choice === "fit" ? bounds.max : choice ?? device.width, bounds);
  // A narrow editor must not silently cross a breakpoint. Scale the surface
  // while leaving the website's CSS viewport inside the active range.
  const scale = Math.min(1, Math.max(1, area.width) / width);
  return { width, height: Math.ceil(area.height / scale), scale, bounds };
}
