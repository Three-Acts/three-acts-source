import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, PencilLine, Plus, RefreshCw, Trash2, UserCircle } from "lucide-react";
import type { InvitationView, MembersView, MemberView, WorkspaceRole } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { copyText } from "../lib/copy-text";
import { emailInitials } from "../lib/format";
import { Button, ConfirmDialog } from "../components/atoms";
import {
  CardMenu,
  EmptyState,
  InviteMemberDialog,
  KEPT_COPY,
  MemberRow,
  MemberRowSkeleton,
  MemberTable,
  RoleMenu,
  PageHeader,
  agencyAdminsNote,
  isOnlyAdmin,
  lastActiveLabel,
  memberInvitationSentCopy,
  memberRoleChangedTitle,
  membersSummary,
  noMembersCopy,
  removeMemberCopy,
  roleLabel,
  useActionToasts,
  useDialog,
  useInvitationToasts,
  workspaceRoleCopy,
  type Navigate,
  type RoleMenuAnchor,
  type RoleOption
} from "../components/dashboard";
import { relativeTime } from "../components/dashboard/notification-text";
import { WORKSPACES_PATH } from "../cms/workspace-paths";
import type { DirectoryWorkspace } from "./workspaces-dashboard";

type MembersState = { status: "loading" } | { status: "error" } | { status: "ready"; view: MembersView };

type WorkspaceMembersTabProps = {
  agency: AgencyClient;
  workspace: DirectoryWorkspace;
  navigate: Navigate;
  /** Keeps the workspace's member count in the directory in step. */
  onMemberCount: (count: number) => void;
};

function matches(query: string, ...terms: (string | undefined)[]) {
  const needle = query.trim().toLowerCase();
  return !needle || terms.some((term) => term?.toLowerCase().includes(needle));
}

/**
 * A client workspace's people: the client's own members and any agency
 * teammates added to it (tagged Agency), then pending invitations. Workspace
 * admins invite, change roles and remove people; editors only look.
 */
export function WorkspaceMembersTab({ agency, navigate, onMemberCount, workspace }: WorkspaceMembersTabProps) {
  const { toast, settled, failed } = useActionToasts();
  const invitationToasts = useInvitationToasts();
  const [state, setState] = useState<MembersState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const invite = useDialog();
  const remove = useDialog<MemberView>();
  const revoke = useDialog<InvitationView>();
  const [roleFor, setRoleFor] = useState<MemberView>();
  const rows = useRef(new Map<string, { row?: HTMLDivElement | null; role?: HTMLDivElement | null }>());
  const { key, name: workspaceName } = workspace;
  const manage = workspace.capabilities.manageMembers;
  const canInvite = workspace.capabilities.invite;

  useEffect(() => {
    let current = true;
    agency.members(key).then(
      (view) => current && setState({ status: "ready", view }),
      () => current && setState({ status: "error" })
    );
    return () => {
      current = false;
    };
  }, [agency, attempt, key]);

  const view = state.status === "ready" ? state.view : undefined;

  /** The picker opens under the row's role cell. */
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

  const roleOptions = useMemo<RoleOption<WorkspaceRole>[]>(() => {
    const onlyAdmin = Boolean(view && roleFor && isOnlyAdmin(view, roleFor));
    return (["admin", "editor"] as const).map((value) => ({
      value,
      label: workspaceRoleCopy[value].label,
      description: value === "editor" && onlyAdmin ? "Make someone else an admin first." : workspaceRoleCopy[value].description,
      icon: value === "admin" ? <UserCircle size={13} /> : <PencilLine size={13} />,
      disabled: value === "editor" && onlyAdmin
    }));
  }, [roleFor, view]);

  function show(next: MembersView | null) {
    // Null: the change took away the viewer's own access.
    if (!next) {
      navigate(WORKSPACES_PATH);
      return;
    }
    setState({ status: "ready", view: next });
    onMemberCount(next.members.length);
  }

  async function reload() {
    try {
      show(await agency.members(key));
    } catch {
      // The change went through; the table catches up on the next visit.
    }
  }

  async function changeRole(member: MemberView, role: WorkspaceRole) {
    const title = `${member.name}’s role couldn’t be changed`;
    try {
      const next = await agency.changeMemberRole(key, member.id, role);
      settled(title);
      show(next);
      toast.push({ tone: "success", title: memberRoleChangedTitle(member.name, role, workspaceName), duration: 5000 });
    } catch (error) {
      failed(title, error, () => void changeRole(member, role));
    }
  }

  async function removeMember(member: MemberView) {
    const title = `${member.name} couldn’t be removed`;
    try {
      const next = await agency.removeMember(key, member.id);
      settled(title);
      show(next);
      toast.push({ tone: "success", title: `${member.name} removed from ${workspaceName}`, duration: 5000 });
    } catch (error) {
      failed(title, error, () => void removeMember(member));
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
      setState((current) => current.status === "ready"
        ? { status: "ready", view: { ...current.view, invitations: current.view.invitations?.filter(({ id }) => id !== invitation.id) } }
        : current);
      toast.push({ tone: "success", title: `Invitation to ${invitation.email} revoked`, duration: 5000 });
    } catch (error) {
      failed(title, error, () => void revokeInvitation(invitation));
    }
  }

  const members = view?.members.filter((member) => matches(query, member.name, member.email)) ?? [];
  const invitations = view?.invitations?.filter((invitation) => matches(query, invitation.email)) ?? [];
  const empty = Boolean(view && !view.members.length && !view.invitations?.length);
  const nothingMatches = Boolean(view && !empty && !members.length && !invitations.length);
  const note = view ? agencyAdminsNote(view) : undefined;

  // The header's button is text only; the empty state's leads with a plus.
  const inviteButton = (where: "header" | "empty") => (
    <Button className="px-2" disabled={state.status === "loading"} onClick={() => invite.show()} variant="primary">
      {where === "empty" ? <Plus aria-hidden="true" size={13} /> : null}Invite
    </Button>
  );

  return (
    <>
      <PageHeader
        actions={canInvite && state.status !== "error" ? inviteButton("header") : null}
        description={membersSummary(workspaceName, view)}
        kind="tab"
        mark={{ name: workspaceName, src: workspace.logoUrl }}
        search={state.status === "error" || empty ? undefined : { label: "Find a person", placeholder: "Find a person", query, onQuery: setQuery, disabled: state.status === "loading" }}
        title="Members"
      />

      {state.status === "error" ? (
        <EmptyState
          action={<Button onClick={() => {
            setState({ status: "loading" });
            setAttempt((count) => count + 1);
          }}>Try again</Button>}
          description="Check your connection and try again. Nothing you’ve saved is affected."
          icon="warning-circle"
          title="Members couldn’t load"
        />
      ) : view && empty ? (
        <EmptyState
          action={canInvite ? inviteButton("empty") : undefined}
          description={noMembersCopy(view)}
          icon="users-three-20"
          title="Invite the client’s team"
        />
      ) : nothingMatches ? (
        <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Search by a name or an email address.</>} icon="magnifying-glass" title="No matching people" />
      ) : (
        <MemberTable
          detailLabel="Last active"
          footer={note ? <><UserCircle aria-hidden="true" className="shrink-0 text-cms-muted" size={14} />{note}</> : undefined}
          label={`${workspaceName} members`}
        >
          {view ? (
            <>
              {members.map((member) => (
                <MemberRow
                  actions={manage && !member.isYou ? (
                    <CardMenu
                      items={[
                        { label: "Change role", icon: <UserCircle size={13} />, onSelect: () => setRoleFor(member) },
                        { label: `Remove from ${workspaceName}…`, icon: <Trash2 size={13} />, danger: true, onSelect: () => remove.show(member) }
                      ]}
                      label={`${member.name} actions`}
                    />
                  ) : null}
                  detail={lastActiveLabel(member.lastActiveAt)}
                  highlighted={roleFor?.id === member.id}
                  key={member.id}
                  name={member.name}
                  role={roleLabel(member.role)}
                  roleRef={(element) => {
                    rows.current.set(member.id, { ...rows.current.get(member.id), role: element });
                  }}
                  rowRef={(element) => {
                    rows.current.set(member.id, { ...rows.current.get(member.id), row: element });
                  }}
                  secondary={member.email}
                  status={{ tone: "success", label: "Active" }}
                  tag={member.isYou ? "You" : member.agency ? "Agency" : undefined}
                />
              ))}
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
                  detail="—"
                  key={invitation.id}
                  name={invitation.email}
                  role={roleLabel(invitation.role)}
                  secondary={invitation.invitedBy ? `Invited by ${invitation.invitedBy.name} · ${relativeTime(invitation.sentAt)}` : `Invited ${relativeTime(invitation.sentAt).toLowerCase()}`}
                  status={invitation.expired ? { tone: "attention", label: "Expired" } : { tone: "pending", label: "Invited" }}
                />
              ))}
            </>
          ) : Array.from({ length: 4 }, (_, index) => <MemberRowSkeleton key={index} />)}
        </MemberTable>
      )}

      <RoleMenu
        anchor={roleAnchor}
        label={roleFor ? `${roleFor.name}’s role` : "Role"}
        onClose={() => setRoleFor(undefined)}
        onSelect={(role) => roleFor && void changeRole(roleFor, role)}
        open={Boolean(roleFor)}
        options={roleOptions}
        value={roleFor?.role}
      />

      {canInvite ? (
        <InviteMemberDialog
          invite={async (input) => {
            const sent = await agency.inviteMember(key, input);
            settled("Invitation couldn’t be sent");
            invitationToasts.sent(input.email, sent, { title: `Invitation sent to ${input.email}`, description: memberInvitationSentCopy(workspaceName, input.role) });
            void reload();
          }}
          key={`invite-${invite.key}`}
          onClose={invite.hide}
          onFailure={(_email, error, retry) => failed("Invitation couldn’t be sent", error, retry, KEPT_COPY)}
          open={invite.open}
          workspaceName={workspaceName}
        />
      ) : null}
      <ConfirmDialog
        confirmLabel={`Remove from ${workspaceName}`}
        description={removeMemberCopy(workspace.sites.length)}
        onConfirm={() => remove.subject && void removeMember(remove.subject)}
        onOpenChange={(open) => !open && remove.hide()}
        open={remove.open}
        title={`Remove ${remove.subject?.name ?? "them"} from ${workspaceName}?`}
      />
      <ConfirmDialog
        confirmLabel="Revoke invitation"
        description="The link in their email stops working. You can invite them again later."
        onConfirm={() => revoke.subject && void revokeInvitation(revoke.subject)}
        onOpenChange={(open) => !open && revoke.hide()}
        open={revoke.open}
        title={`Revoke the invitation to ${revoke.subject?.email ?? "them"}?`}
      />
    </>
  );
}
