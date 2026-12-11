import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Globe, PencilLine, Plus, RefreshCw, Trash2, UserCircle } from "lucide-react";
import type { InvitationSent, InvitationView, MeView, TeammateView, TeamView } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { copyText } from "../lib/copy-text";
import { emailInitials } from "../lib/format";
import { Button, ConfirmDialog } from "../components/atoms";
import {
  CardMenu,
  EmptyState,
  InviteTeammateDialog,
  KEPT_COPY,
  MemberRow,
  MemberRowSkeleton,
  MemberTable,
  RoleMenu,
  PageHeader,
  WorkspaceAccessDialog,
  accessSavedTitle,
  invitationSentCopy,
  invitationWorkspaces,
  removeTeammateCopy,
  roleChangedCopy,
  roleLabel,
  teamRoleCopy,
  teamSummary,
  teammateWorkspaces,
  useActionToasts,
  useDialog,
  useInvitationToasts,
  type AccessWorkspace,
  type RoleMenuAnchor
} from "../components/dashboard";
import { relativeTime } from "../components/dashboard/notification-text";

type TeamState = { status: "loading" } | { status: "error" } | { status: "ready"; view: TeamView };

type TeamTabProps = {
  agency: AgencyClient;
  me: MeView;
  /** Every client workspace, for choosing what an editor opens. */
  workspaces: AccessWorkspace[];
};

const roleOptions = (["admin", "editor"] as const).map((value) => ({
  value,
  label: teamRoleCopy[value].label,
  description: teamRoleCopy[value].description,
  icon: value === "admin" ? <UserCircle size={13} /> : <PencilLine size={13} />
}));

function matches(query: string, ...terms: (string | undefined)[]) {
  const needle = query.trim().toLowerCase();
  return !needle || terms.some((term) => term?.toLowerCase().includes(needle));
}

/**
 * The agency team: everyone with their role, the workspaces they open and
 * whether they've joined, then pending invitations. Owners and admins
 * invite, change roles and access, and remove people; editors only look.
 */
export function TeamTab({ agency, me, workspaces }: TeamTabProps) {
  const { toast, settled, failed } = useActionToasts();
  const invitationToasts = useInvitationToasts();
  const [team, setTeam] = useState<TeamState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const invite = useDialog();
  const access = useDialog<TeammateView>();
  const remove = useDialog<TeammateView>();
  const revoke = useDialog<InvitationView>();
  const [roleFor, setRoleFor] = useState<TeammateView>();
  const rows = useRef(new Map<string, { row?: HTMLDivElement | null; role?: HTMLDivElement | null }>());
  const manage = me.capabilities.manageTeam;

  useEffect(() => {
    let current = true;
    agency.team().then(
      (view) => current && setTeam({ status: "ready", view }),
      () => current && setTeam({ status: "error" })
    );
    return () => {
      current = false;
    };
  }, [agency, attempt]);

  const view = team.status === "ready" ? team.view : undefined;
  const workspaceNames = useMemo(() => new Map(workspaces.map(({ key, name }) => [key, name])), [workspaces]);

  /** The picker opens under the role column of the row, aligned with its role. */
  const roleAnchor = useMemo<RoleMenuAnchor | null>(() => {
    if (!roleFor) return null;
    const refs = () => rows.current.get(roleFor.id);
    return {
      getBoundingClientRect: () => {
        const row = refs()?.row?.getBoundingClientRect();
        const role = refs()?.role?.getBoundingClientRect();
        return row && role ? DOMRect.fromRect({ x: role.left, y: row.top, width: role.width, height: row.height }) : new DOMRect();
      },
      contextElement: rows.current.get(roleFor.id)?.row ?? undefined
    };
  }, [roleFor]);

  async function reload() {
    try {
      setTeam({ status: "ready", view: await agency.team() });
    } catch {
      // The change went through; the table catches up on the next visit.
    }
  }

  async function changeRole(person: TeammateView, role: "admin" | "editor") {
    const title = `${person.name}’s role couldn’t be changed`;
    try {
      const next = await agency.updateTeammate(person.id, { role });
      settled(title);
      setTeam({ status: "ready", view: next });
      const updated = next.people.find(({ id }) => id === person.id);
      const count = updated && updated.workspaces !== "all" ? updated.workspaces.count : 0;
      toast.push({ tone: "success", ...roleChangedCopy(person.name, role, count), duration: 6000 });
    } catch (error) {
      failed(title, error, () => void changeRole(person, role));
    }
  }

  async function removeTeammate(person: TeammateView) {
    const title = `${person.name} couldn’t be removed`;
    try {
      const next = await agency.removeTeammate(person.id);
      settled(title);
      setTeam({ status: "ready", view: next });
      toast.push({ tone: "success", title: `${person.name} removed from the team`, duration: 5000 });
    } catch (error) {
      failed(title, error, () => void removeTeammate(person));
    }
  }

  async function resend(invitation: InvitationView) {
    const title = `The invitation to ${invitation.email} couldn’t be resent`;
    try {
      const sent = await agency.resendInvitation(invitation.id);
      settled(title);
      invitationToasts.resent(invitation.email, sent);
      void reload();
    } catch (error) {
      failed(title, error, () => void resend(invitation));
    }
  }

  async function copyInvitationLink(invitation: InvitationView) {
    const title = "The invitation link couldn’t be copied";
    try {
      const link = await agency.invitationLink(invitation.id);
      settled(title);
      if (await copyText(link)) toast.push({ tone: "success", title: "Invitation link copied", description: `Only ${invitation.email} can use it.`, duration: 4000 });
      else toast.push({ tone: "error", emphasis: "tinted", title, description: `Select and copy it: ${link}` });
    } catch (error) {
      failed(title, error, () => void copyInvitationLink(invitation));
    }
  }

  async function revokeInvitation(invitation: InvitationView) {
    const title = `The invitation to ${invitation.email} couldn’t be revoked`;
    try {
      await agency.revokeInvitation(invitation.id);
      settled(title);
      setTeam((current) => current.status === "ready"
        ? { status: "ready", view: { ...current.view, invitations: current.view.invitations?.filter(({ id }) => id !== invitation.id) } }
        : current);
      toast.push({ tone: "success", title: `Invitation to ${invitation.email} revoked`, duration: 5000 });
    } catch (error) {
      failed(title, error, () => void revokeInvitation(invitation));
    }
  }

  function sentToast(email: string, role: "admin" | "editor", keys: string[], sent: InvitationSent) {
    invitationToasts.sent(email, sent, { title: `Invitation sent to ${email}`, description: invitationSentCopy(role, keys.flatMap((key) => workspaceNames.get(key) ?? [])) });
  }

  const people = view?.people.filter((person) => matches(query, person.name, person.email)) ?? [];
  const invitations = view?.invitations?.filter((invitation) => matches(query, invitation.email)) ?? [];
  const justYou = Boolean(view && view.people.length === 1 && !view.invitations?.length);
  const nothingMatches = Boolean(view && !people.length && !invitations.length);

  // The header's button is text only; the empty state's leads with a plus.
  const inviteButton = (where: "header" | "empty") => (
    <Button className="px-2" disabled={team.status === "loading"} onClick={() => invite.show()} variant="primary">
      {where === "empty" ? <Plus aria-hidden="true" size={13} /> : null}Invite teammate
    </Button>
  );

  return (
    <>
      <PageHeader
        actions={manage && team.status !== "error" ? inviteButton("header") : null}
        description={teamSummary(view?.agencyName ?? me.agency.name, view)}
        kind="tab"
        search={team.status === "error" || justYou ? undefined : { label: "Find a person", placeholder: "Find a person", query, onQuery: setQuery, disabled: team.status === "loading" }}
        title="Team"
      />

      {team.status === "error" ? (
        <EmptyState
          action={<Button onClick={() => {
            setTeam({ status: "loading" });
            setAttempt((count) => count + 1);
          }}>Try again</Button>}
          description="Check your connection and try again. Nothing you’ve saved is affected."
          icon="warning-circle"
          title="The team couldn’t load"
        />
      ) : nothingMatches ? (
        <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Search by a name or an email address.</>} icon="magnifying-glass" title="No matching people" />
      ) : (
        <MemberTable detailLabel="Workspaces" label={view ? `${view.agencyName} team` : "Team"}>
          {view ? (
            <>
              {people.map((person) => {
                const canChange = manage && !person.isYou && person.role !== "owner";
                return (
                  <MemberRow
                    actions={canChange ? (
                      <CardMenu
                        items={[
                          { label: "Change role", icon: <UserCircle size={13} />, onSelect: () => setRoleFor(person) },
                          ...(person.role === "editor" ? [{ label: "Workspace access…", icon: <Globe size={13} />, onSelect: () => access.show(person) }] : []),
                          { label: "Remove from team…", icon: <Trash2 size={13} />, danger: true, onSelect: () => remove.show(person) }
                        ]}
                        label={`${person.name} actions`}
                      />
                    ) : null}
                    detail={teammateWorkspaces(person)}
                    highlighted={roleFor?.id === person.id}
                    key={person.id}
                    name={person.name}
                    role={roleLabel(person.role)}
                    roleRef={(element) => {
                      rows.current.set(person.id, { ...rows.current.get(person.id), role: element });
                    }}
                    rowRef={(element) => {
                      rows.current.set(person.id, { ...rows.current.get(person.id), row: element });
                    }}
                    secondary={person.email}
                    status={{ tone: "success", label: "Active" }}
                    tag={person.isYou ? "You" : undefined}
                  />
                );
              })}
              {invitations.map((invitation) => (
                <MemberRow
                  actions={(
                    <CardMenu
                      items={[
                        { label: "Resend invitation", icon: <RefreshCw size={13} />, onSelect: () => void resend(invitation) },
                        { label: "Copy invitation link", icon: <Copy size={13} />, onSelect: () => void copyInvitationLink(invitation) },
                        { label: "Revoke invitation…", icon: <Trash2 size={13} />, danger: true, onSelect: () => revoke.show(invitation) }
                      ]}
                      label={`Invitation to ${invitation.email} actions`}
                    />
                  )}
                  avatar={emailInitials(invitation.email)}
                  detail={invitationWorkspaces(invitation)}
                  key={invitation.id}
                  name={invitation.email}
                  role={roleLabel(invitation.role)}
                  secondary={invitation.invitedBy ? `Invited by ${invitation.invitedBy.name} · ${relativeTime(invitation.sentAt)}` : `Invited ${relativeTime(invitation.sentAt).toLowerCase()}`}
                  status={invitation.expired ? { tone: "attention", label: "Expired" } : { tone: "pending", label: "Invited" }}
                />
              ))}
            </>
          ) : Array.from({ length: 5 }, (_, index) => <MemberRowSkeleton key={index} />)}
        </MemberTable>
      )}

      {justYou && manage && !query ? (
        <EmptyState
          action={inviteButton("empty")}
          description="Admins share the running of every workspace. Editors only open the workspaces you choose."
          icon="users-three-20"
          title="Invite your team"
        />
      ) : null}

      <RoleMenu
        anchor={roleAnchor}
        label={roleFor ? `${roleFor.name}’s role` : "Role"}
        onClose={() => setRoleFor(undefined)}
        onSelect={(role) => roleFor && void changeRole(roleFor, role)}
        open={Boolean(roleFor)}
        options={roleOptions}
        value={roleFor?.role === "owner" ? undefined : roleFor?.role}
      />

      {view ? (
        <InviteTeammateDialog
          agencyName={view.agencyName}
          invite={async (input) => {
            const sent = await agency.inviteTeammate(input);
            settled(`${input.email} couldn’t be invited`);
            sentToast(input.email, input.role, input.workspaceKeys, sent);
            void reload();
          }}
          key={`invite-${invite.key}`}
          onClose={invite.hide}
          onFailure={(email, error, retry) => failed(`${email} couldn’t be invited`, error, retry, KEPT_COPY)}
          open={invite.open}
          workspaces={workspaces}
        />
      ) : null}
      {access.subject ? (
        <WorkspaceAccessDialog
          current={access.subject.workspaces === "all" ? [] : access.subject.workspaces.keys ?? []}
          key={`access-${access.key}`}
          name={access.subject.name}
          onClose={access.hide}
          onFailure={(error, retry) => access.subject && failed(`${access.subject.name}’s access couldn’t be saved`, error, retry, KEPT_COPY)}
          open={access.open}
          save={async (keys) => {
            const person = access.subject;
            if (!person) return;
            const next = await agency.updateTeammate(person.id, { workspaceKeys: keys });
            settled(`${person.name}’s access couldn’t be saved`);
            setTeam({ status: "ready", view: next });
            toast.push({ tone: "success", title: accessSavedTitle(person.name, keys.length), duration: 5000 });
          }}
          workspaces={workspaces}
        />
      ) : null}
      <ConfirmDialog
        confirmLabel="Remove from team"
        description={remove.subject ? removeTeammateCopy(remove.subject) : ""}
        onConfirm={() => remove.subject && void removeTeammate(remove.subject)}
        onOpenChange={(open) => !open && remove.hide()}
        open={remove.open}
        title={`Remove ${remove.subject?.name ?? "them"} from the team?`}
      />
      <ConfirmDialog
        confirmLabel="Revoke invitation"
        description="Their link stops working straight away. You can invite them again later."
        onConfirm={() => revoke.subject && void revokeInvitation(revoke.subject)}
        onOpenChange={(open) => !open && revoke.hide()}
        open={revoke.open}
        title={`Revoke the invitation to ${revoke.subject?.email ?? "them"}?`}
      />
    </>
  );
}
