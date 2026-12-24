import type { ApiFetch } from "@three-acts/sdk/auth";

/** A website account, distinct from the editor who can administer this site. */
export type WebsiteMember = {
  id: string;
  name: string;
  email: string;
  status: "active" | "invited" | "disabled";
  roles: string[];
  effectiveRoles: string[];
  suspended: boolean;
  version: number;
};

export type MemberDirectory = {
  configured: boolean;
  policyVersion: number;
  roles: { id: string; label: string }[];
  roleLabels: Record<string, string>;
  members: WebsiteMember[];
};

export const memberStatus = (member: WebsiteMember) => member.suspended ? "suspended" : member.status;

export function currentRoles(member: WebsiteMember, directory: MemberDirectory) {
  if (memberStatus(member) !== "active") return [];
  return member.effectiveRoles.map(id => directory.roleLabels[id] ?? "Other role");
}

export function searchMembers(directory: MemberDirectory, query: string, status: string) {
  const term = query.toLowerCase().trim();
  return directory.members.filter(member =>
    (status === "all" || status === memberStatus(member)) &&
    (!term || [member.name, member.email, ...currentRoles(member, directory)].some(value => value.toLowerCase().includes(term)))
  );
}

/** Only explicit assignments are editable. Never turn paid or inherited access into a permanent grant. */
export function saveMembership(apiFetch: ApiFetch, directory: MemberDirectory, member: WebsiteMember, roles: string[], suspended: boolean) {
  const { id, version } = member;
  return apiFetch<{ saved: true }>("/cms/members", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, roles, suspended, version, policyVersion: directory.policyVersion })
  });
}
