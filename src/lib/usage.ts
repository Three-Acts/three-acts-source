import type { SiteUsage } from "../cms/site-forms";
import { formatFileSize } from "../components/atoms/file-utils";

export type UsageMeter = {
  label: string;
  help: string;
  used: string;
  /** 0 to 100, rounded so it never reads as full before it is. */
  percent: number;
  level: "ok" | "near" | "full";
  /** What to do, once it's nearly full. */
  advice?: string;
};

const WARN_FROM = 80;
const count = (value: number) => value.toLocaleString("en");

export function usageMeters(usage: SiteUsage): UsageMeter[] {
  const meter = (label: string, help: string, value: number, max: number, text: (amount: number) => string, near: string, full: string): UsageMeter => {
    const share = max > 0 ? (value / max) * 100 : 0;
    const percent = Math.min(100, value >= max ? 100 : Math.min(99, Math.floor(share)));
    const level = value >= max ? "full" : share >= WARN_FROM ? "near" : "ok";
    return { label, help, used: `${text(value)} of ${text(max)}`, percent, level, advice: level === "ok" ? undefined : level === "near" ? near : full };
  };
  return [
    meter("Items", "Everything in your collections, pages and settings.", usage.records, usage.maxRecords, count,
      "Almost full. Delete items you no longer need to make room.", "Full. Delete items you no longer need before adding more."),
    meter("Content size", "The text and settings in those items. Images and files aren’t counted.", usage.bytes, usage.maxBytes, formatFileSize,
      "Almost full. Delete items you no longer need, or shorten very long ones.", "Full. Changes may not save until you delete or shorten some items."),
    meter("Form messages", "Messages people have sent through your forms.", usage.submissions, usage.maxSubmissions, count,
      "Almost full. Export old messages, then delete them to make room.", "Full. New messages are being refused. Export old messages, then delete them.")
  ];
}
