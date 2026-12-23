import { isSlug, NAME_MAX, SLUG_MAX } from "@three-acts/authoring/agency";
import { WORKSPACES_PATH } from "../../cms/workspace-paths";
import { plural } from "../../lib/plural";
import { joinNames } from "./team-text";

/**
 * A client workspace's Settings tab as plain values, and the wording around
 * it, kept apart from the screen so it can be tested without rendering.
 */

export type WorkspaceSettingsField = "name" | "slug";
export type WorkspaceSettingsDraft = { name: string; slug: string };
export type WorkspaceSettingsErrors = Partial<Record<WorkspaceSettingsField, string>>;

export const WORKSPACE_SETTINGS_FIELDS = ["name", "slug"] as const;

type Saved = { name: string; slug: string };

export function workspaceSettingsDraft(saved: Saved): WorkspaceSettingsDraft {
  return { name: saved.name, slug: saved.slug };
}

export function changedWorkspaceFields(draft: WorkspaceSettingsDraft, saved: Saved): WorkspaceSettingsField[] {
  const changed: WorkspaceSettingsField[] = [];
  if (draft.name.trim() !== saved.name) changed.push("name");
  if (draft.slug.trim() !== saved.slug) changed.push("slug");
  return changed;
}

/** What Save sends: only what changed. */
export function workspaceSettingsPatch(draft: WorkspaceSettingsDraft, changed: WorkspaceSettingsField[]) {
  return {
    ...(changed.includes("name") ? { name: draft.name.trim() } : {}),
    ...(changed.includes("slug") ? { slug: draft.slug.trim() } : {})
  };
}

/** Save checks the fields first; the server checks the same rules again. */
export function validateWorkspaceSettings(draft: WorkspaceSettingsDraft): WorkspaceSettingsErrors {
  const errors: WorkspaceSettingsErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Enter a name for the workspace.";
  else if (name.length > NAME_MAX) errors.name = `Use ${NAME_MAX} characters or fewer.`;
  const slug = draft.slug.trim();
  if (!slug) errors.slug = "Enter an address.";
  else if (!isSlug(slug)) errors.slug = `Use lowercase letters, numbers and single hyphens, up to ${SLUG_MAX} characters.`;
  return errors;
}

/** The address field's description follows what's typed, while it's a usable address. */
export function addressDescription(draftSlug: string, savedSlug: string): string {
  const shown = isSlug(draftSlug.trim()) ? draftSlug.trim() : savedSlug;
  return `Used in links like ${WORKSPACES_PATH}/${shown}. Changing it breaks links people have saved.`;
}

export function changeAddressCopy(from: string, to: string): string {
  return `Links to ${WORKSPACES_PATH}/${from} stop working. People need the new link: ${WORKSPACES_PATH}/${to}.`;
}

export function addressTakenMessage(slug: string): string {
  return `Another workspace already uses ${slug}.`;
}

/** The toast after saving: where the workspace lives now, when that changed. */
export function workspaceSavedCopy(name: string, slug: string, slugChanged: boolean): { title: string; description?: string } {
  return slugChanged ? { title: "Settings saved", description: `${name} is now at ${WORKSPACES_PATH}/${slug}.` } : { title: "Settings saved" };
}

/**
 * The danger zone's line. Deleting detaches the workspace from the CMS; the
 * sites' databases and media stay with the agency's hosting.
 */
export function deleteWorkspaceSummary(siteCount: number, archivedCount = 0): string {
  const summary = siteCount
    ? `Its ${plural(siteCount, "site leaves", "sites leave")} the CMS and everyone in it loses access. Their databases and media stay with your hosting.`
    : "It leaves the CMS and everyone in it loses access.";
  return archivedCount ? `${summary} Its ${plural(archivedCount, "archived site", "archived sites")} can’t be restored afterwards.` : summary;
}

const fieldNames: Record<WorkspaceSettingsField, string> = { name: "the workspace name", slug: "the workspace address" };

/** What leaving without saving loses. */
export function workspaceDiscardCopy(changed: WorkspaceSettingsField[]): string {
  const names = joinNames(changed.map((field) => fieldNames[field]));
  return changed.length === 1 ? `Your change to ${names} will be lost.` : `Your changes to ${names} will be lost.`;
}

export const LOGO_RULE = "Square PNG or SVG, at least 128 px.";
export const LOGO_REJECTED = { title: "That logo couldn’t be used", description: "Use a square PNG or SVG at least 128 px wide." };
