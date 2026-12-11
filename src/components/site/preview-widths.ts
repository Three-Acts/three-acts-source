import type { DashboardIconName } from "../dashboard/dashboard-icon";

export type PreviewWidth = { id: string; width: number };

/** The three widths the top bar offers in preview, widest first. */
export const PREVIEW_DEVICES: Array<PreviewWidth & { label: string; icon: DashboardIconName }> = [
  { id: "desktop", label: "Desktop", icon: "laptop", width: 1280 },
  { id: "tablet", label: "Tablet", icon: "device-tablet", width: 768 },
  { id: "mobile", label: "Mobile", icon: "device-mobile", width: 390 }
];

/** "…" in the device switch: other common breakpoints. */
export const OTHER_PREVIEW_WIDTHS = [1440, 1024, 834, 360];
