import type { MembersView, MemberView, PersonSummary, WorkspaceRole } from "@three-acts/authoring/agency";
import { joinNames, plural } from "./team-text";

/**
 * A client workspace's Members tab and invite dialog, in words: kept apart
 * from the components so they can be tested without rendering.
 */

export const workspaceRoleCopy: Record<WorkspaceRole, {
  label: string;
  /** Under the role in Change role. */
  description: string;
  /** Under the role in the invite dialog's menu. */
  option: string;
  /** Under the Role field once chosen. */
  field: (workspace: string) => string;
}> = {
  admin: {
    label: "Admin",
    description: "Can invite people and manage sites.",
    option: "Also invite people and manage sites.",
    field: (workspace) => `Admins can also invite people and manage sites in ${workspace}.`
  },
  editor: {
    label: "Editor",
    description: "Edit and publish every site.",
    option: "Edit and publish every site.",
    field: (workspace) => `Editors can edit and publish every site in ${workspace}.`
  }
};

/** "Cedar House · 4 members, 1 invitation pending", or "· No members yet" for a workspace only the agency opens. */
export function membersSummary(workspaceName: string, view: Pick<MembersView, "members" | "invitations"> | undefined): string {
  if (!view) return workspaceName;
  const pending = view.invitations?.length ?? 0;
  if (!view.members.length && !pending) return `${workspaceName} · No members yet`;
  const parts = [plural(view.members.length, "member", "members")];
  if (pending) parts.push(`${plural(pending, "invitation", "invitations")} pending`);
  return `${workspaceName} · ${parts.join(", ")}`;
}

const names = (people: PersonSummary[]) => joinNames(people.map(({ name }) => name));

/** Under the table: agency admins open every workspace without being members. */
export function agencyAdminsNote(view: Pick<MembersView, "agencyAdmins" | "agencyName" | "workspace">): string | undefined {
  const admins = view.agencyAdmins;
  if (!admins.length) return undefined;
  return `${names(admins)} can also open ${view.workspace.name} as ${admins.length === 1 ? "an admin" : "admins"} at ${view.agencyName}.`;
}

/** The empty state when nobody from the client has been added yet. */
export function noMembersCopy(view: Pick<MembersView, "agencyAdmins" | "workspace">): string {
  const invite = `Add people from ${view.workspace.name} so they can edit their own sites.`;
  const admins = view.agencyAdmins;
  return admins.length ? `${invite} ${names(admins)} can already open it as ${admins.length === 1 ? "an agency admin" : "agency admins"}.` : invite;
}

/** A workspace keeps at least one admin: its only admin can't become an editor. */
export function isOnlyAdmin(view: Pick<MembersView, "members">, member: Pick<MemberView, "id" | "role">): boolean {
  if (member.role !== "admin") return false;
  return view.members.filter(({ role }) => role === "admin").length === 1;
}

export function memberRoleChangedTitle(name: string, role: WorkspaceRole, workspaceName: string): string {
  return `${name} is now ${role === "admin" ? "an admin" : "an editor"} of ${workspaceName}`;
}

/** What removing someone from the workspace takes away. */
export function removeMemberCopy(siteCount: number): string {
  const lost = siteCount ? `its ${plural(siteCount, "site", "sites")}` : "it";
  return `They lose access to ${lost} straight away. Content they made stays.`;
}

export function memberInvitationSentCopy(workspaceName: string, role: WorkspaceRole): string {
  return `They’ll join ${workspaceName} as ${role === "admin" ? "an Admin" : "an Editor"} once they accept.`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "2 hours ago", "Today", "Yesterday", "3 days ago", then a date; "—" for someone who hasn't signed in yet. */
export function lastActiveLabel(at: string | undefined, now = Date.now()): string {
  if (!at) return "—";
  const time = Date.parse(at);
  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE) return "Just now";
  if (elapsed < HOUR) return `${plural(Math.floor(elapsed / MINUTE), "minute", "minutes")} ago`;
  if (elapsed < 6 * HOUR) return `${plural(Math.floor(elapsed / HOUR), "hour", "hours")} ago`;
  const calendarDay = (value: number) => new Date(value).toDateString();
  if (calendarDay(time) === calendarDay(now)) return "Today";
  if (calendarDay(time) === calendarDay(now - DAY)) return "Yesterday";
  const days = Math.max(2, Math.round(elapsed / DAY));
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(time));
}
