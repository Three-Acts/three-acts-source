import type { InvitationView, TeammateView, TeamRole, TeamView } from "@three-acts/authoring/agency";
import { plural } from "../../lib/plural";

/**
 * The Team tab's wording, kept apart from the components so it can be
 * tested without rendering.
 */

/** Only usable links are pending. Expired and blocked invitations need action. */
export function invitationSummary(invitations: InvitationView[] = []): string[] {
  const blocked = invitations.filter((item) => item.blocked).length;
  const expired = invitations.filter((item) => !item.blocked && item.expired).length;
  const pending = invitations.length - blocked - expired;
  const count = (value: number) => plural(value, "invitation", "invitations");
  return [
    ...(pending ? [`${count(pending)} pending`] : []),
    ...(blocked ? [`${count(blocked)} blocked`] : []),
    ...(expired ? [`${count(expired)} expired`] : [])
  ];
}

export const teamRoleCopy: Record<Exclude<TeamRole, "owner">, { label: string; description: string; invite: string }> = {
  admin: { label: "Admin", description: "Creates workspaces and manages the team.", invite: "Admins open every workspace, create workspaces and manage the team." },
  editor: { label: "Editor", description: "Works in the workspaces they’re added to.", invite: "Editors open only the workspaces you choose." }
};

export function roleLabel(role: string): string {
  return role === "owner" ? "Owner" : role === "admin" ? "Admin" : role === "editor" ? "Editor" : role;
}

/** "Three Acts Studio · 4 people, 1 invitation pending", or "· Just you" for a new agency. */
export function teamSummary(agencyName: string, view: TeamView | undefined): string {
  if (!view) return agencyName;
  const people = view.people.length;
  if (people === 1 && !view.invitations?.length) return `${agencyName} · Just you`;
  const parts = [plural(people, "person", "people"), ...invitationSummary(view.invitations)];
  return `${agencyName} · ${parts.join(", ")}`;
}

export function teammateWorkspaces(person: Pick<TeammateView, "workspaces">): string {
  return person.workspaces === "all" ? "All workspaces" : plural(person.workspaces.count, "workspace", "workspaces");
}

export function invitationWorkspaces(invitation: Pick<InvitationView, "role" | "workspaceKeys">): string {
  return invitation.role === "editor" ? plural(invitation.workspaceKeys?.length ?? 0, "workspace", "workspaces") : "All workspaces";
}

/** "Cedar House and Northline Goods", "A, B and C". */
export function joinNames(names: string[]): string {
  return new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" }).format(names);
}

/** What removing someone from the team takes away. */
export function removeTeammateCopy(person: Pick<TeammateView, "workspaces">): string {
  const lost = person.workspaces === "all"
    ? "every workspace"
    : person.workspaces.count
      ? `their ${plural(person.workspaces.count, "workspace", "workspaces")}`
      : "the team";
  return `They lose access to ${lost} straight away. Anything they made stays.`;
}

/** The toast after a role change: what the new role means for them. */
export function roleChangedCopy(name: string, role: "admin" | "editor", workspaceCount: number): { title: string; description: string } {
  if (role === "admin") return { title: `${name} is now an admin`, description: "They can open every workspace and manage the team." };
  return {
    title: `${name} is now an editor`,
    description: workspaceCount
      ? `They keep the ${plural(workspaceCount, "workspace", "workspaces")} they were added to. Change that in Workspace access.`
      : "Choose the workspaces they can open in Workspace access."
  };
}

/** The toast after saving an editor's workspace access. */
export function accessSavedTitle(name: string, count: number): string {
  return count ? `${name} can open ${plural(count, "workspace", "workspaces")}` : `${name} can’t open any workspaces`;
}

/** The toast after an invitation goes out by email: what they'll open once they accept. */
export function invitationSentCopy(role: "admin" | "editor", workspaceNames: string[]): string {
  if (role === "admin") return "They can open every workspace once they accept.";
  return workspaceNames.length
    ? `They can open ${joinNames(workspaceNames)} once they accept.`
    : "They join with no workspaces. Choose some in Workspace access once they accept.";
}
