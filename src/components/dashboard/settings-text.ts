import type { AgencySettingsView } from "@three-acts/authoring/agency";
import { isEmail, normalizeDomains } from "@three-acts/authoring/agency";
import { parseTags, serializeTags } from "../../lib/tags";
import { plural } from "../../lib/plural";
import { joinNames } from "./team-text";

/**
 * The agency Settings tab's form as plain values, and the wording around it,
 * kept apart from the screen so it can be tested without rendering.
 */

export type SettingsField = "name" | "replyTo" | "teamDomains" | "clientsCanInvite";
export type SettingsDraft = { name: string; replyTo: string; teamDomains: string; clientsCanInvite: boolean };
export type SettingsErrors = Partial<Record<Exclude<SettingsField, "clientsCanInvite">, string>>;

export const SETTINGS_FIELDS = ["name", "replyTo", "teamDomains"] as const;

export function settingsDraft(view: AgencySettingsView): SettingsDraft {
  return { name: view.name, replyTo: view.replyTo ?? "", teamDomains: serializeTags(view.teamDomains), clientsCanInvite: view.clientsCanInvite };
}

const domainList = (value: string) => parseTags(value).map((domain) => domain.toLowerCase().replace(/^@/, ""));
const sameList = (left: string[], right: string[]) => left.length === right.length && left.every((item, index) => item === right[index]);

/** The fields whose value differs from what's saved, in form order. */
export function changedFields(draft: SettingsDraft, saved: AgencySettingsView): SettingsField[] {
  const changed: SettingsField[] = [];
  if (draft.name.trim() !== saved.name) changed.push("name");
  if (draft.replyTo.trim().toLowerCase() !== (saved.replyTo ?? "")) changed.push("replyTo");
  if (!sameList(domainList(draft.teamDomains), saved.teamDomains)) changed.push("teamDomains");
  if (draft.clientsCanInvite !== saved.clientsCanInvite) changed.push("clientsCanInvite");
  return changed;
}

/** What Save sends: only what changed. */
export function settingsPatch(draft: SettingsDraft, changed: SettingsField[]) {
  return {
    ...(changed.includes("name") ? { name: draft.name.trim() } : {}),
    ...(changed.includes("replyTo") ? { replyTo: draft.replyTo.trim() } : {}),
    ...(changed.includes("teamDomains") ? { teamDomains: domainList(draft.teamDomains) } : {}),
    ...(changed.includes("clientsCanInvite") ? { clientsCanInvite: draft.clientsCanInvite } : {})
  };
}

/** Save checks the fields first; the server checks the same rules again. */
export function validateSettings(draft: SettingsDraft): SettingsErrors {
  const errors: SettingsErrors = {};
  if (!draft.name.trim()) errors.name = "Enter a name for the agency.";
  else if (draft.name.trim().length > 80) errors.name = "Use 80 characters or fewer.";
  const replyTo = draft.replyTo.trim();
  if (replyTo && !isEmail(replyTo.toLowerCase())) errors.replyTo = "Enter a full email address, like team@studio.example.";
  try {
    normalizeDomains("teamDomains", domainList(draft.teamDomains));
  } catch (error) {
    errors.teamDomains = error instanceof Error ? error.message : "Enter domains like studio.com.";
  }
  return errors;
}

/** "1 field needs fixing", "2 fields need fixing". */
export function fieldsNeedFixing(count: number): string {
  return count === 1 ? "1 field needs fixing" : `${count} fields need fixing`;
}

const fieldNames: Record<SettingsField, string> = {
  name: "the agency name",
  replyTo: "the reply-to email",
  teamDomains: "the team email domains",
  clientsCanInvite: "client invitations"
};

/** What leaving without saving loses. */
export function discardCopy(changed: SettingsField[]): string {
  if (changed.length > 2) return `Your ${plural(changed.length, "change", "changes")} will be lost.`;
  const names = joinNames(changed.map((field) => fieldNames[field]));
  return changed.length === 1 ? `Your change to ${names} will be lost.` : `Your changes to ${names} will be lost.`;
}
