import { useCallback, useMemo, useRef, useState } from "react";
import { PencilLineIcon, PlusIcon, TrashIcon, UserCircleIcon } from "@phosphor-icons/react";
import type { InvitationView, MembersView, MemberView, WorkspaceRole } from "@three-acts/authoring/agency";
import { EditorAccessDialog } from "../components/dashboard/member-dialogs";
import type { AgencyClient, EditorAccess } from "../cms/agency-client";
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
import { InvitationRow } from "../components/dashboard/invitation-row";
import { useMemberFocus } from "../components/dashboard/use-member-focus";
import { useMemberList } from "../components/dashboard/use-member-list";
import { WORKSPACES_PATH } from "../cms/workspace-paths";
import type { DirectoryWorkspace } from "./workspaces-dashboard";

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
  const { key, name: workspaceName, capabilities } = workspace;
  const { manageMembers: manage, invite: canInvite } = capabilities;
  const { toast, settled, failed } = useActionToasts(`${manage}:${canInvite}`);
  const invitationToasts = useInvitationToasts(agency, canInvite);
  const read = useCallback(() => agency.members(key), [agency, key]);
  const { state, update: setState, reload } = useMemberList(read, capabilities);
  const [query, setQuery] = useState("");
  const invite = useDialog(canInvite);
  const accessDialog = useDialog<MemberView & { access?: EditorAccess }>(Boolean(manage && capabilities.editorAccess && agency.setEditorAccess));
  const remove = useDialog<MemberView>(manage);
  const revoke = useDialog<InvitationView>(canInvite);
  const [roleFor, setRoleFor] = useState<MemberView>();
  const rows = useRef(new Map<string, { row?: HTMLDivElement | null; role?: HTMLDivElement | null }>());
  if (!manage && roleFor) setRoleFor(undefined);

  const view = useMemo(() => state.status !== "ready" ? undefined : canInvite ? state.view : { ...state.view, invitations: undefined }, [canInvite, state]);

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
      icon: value === "admin" ? <UserCircleIcon aria-hidden="true" size={13} /> : <PencilLineIcon aria-hidden="true" size={13} />,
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
      reload();
    } catch (error) {
      failed(title, error, () => void resend(invitation));
    }
  }

  async function revokeInvitation(invitation: InvitationView) {
    const title = `The invitation to ${invitation.email} couldn’t be revoked`;
    try {
      await agency.revokeInvitation(invitation.id);
      invitationToasts.dismissLink(invitation.id);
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

  const inviteNote = manage ? "Ask the agency team to invite people." : "Ask a workspace admin to invite people.";
  const focus = useMemberFocus([
    ...members.filter((member) => manage && !member.isYou).map((person) => person.id),
    ...invitations.map((invitation) => invitation.id)
  ], canInvite);

  // The header's button is text only; the empty state's leads with a plus.
  const inviteButton = (where: "header" | "empty") => (
    <Button className="px-2" disabled={state.status === "loading"} onClick={() => invite.show()} ref={where === "header" ? focus.invite : undefined} variant="primary">
      {where === "empty" ? <PlusIcon aria-hidden="true" size={13} /> : null}Invite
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
        status={canInvite ? undefined : inviteNote}
        title="Members"
        titleRef={focus.heading}
      />

      {state.status === "error" ? (
        <EmptyState
          action={<Button onClick={reload}>Try again</Button>}
          description="Check your connection and try again. Nothing you’ve saved is affected."
          icon="warning-circle"
          title="Members couldn’t load"
        />
      ) : view && empty ? (
        <EmptyState
          action={canInvite ? inviteButton("empty") : undefined}
          description={canInvite ? noMembersCopy(view) : note ?? inviteNote}
          icon="users-three-20"
          title={canInvite ? "Invite the client’s team" : "No members yet"}
        />
      ) : nothingMatches ? (
        <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Search by a name or an email address.</>} icon="magnifying-glass" title="No matching people" />
      ) : (
        <MemberTable
          detailLabel="Last active"
          footer={note ? <><UserCircleIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={14} />{note}</> : undefined}
          label={`${workspaceName} members`}
        >
          {view ? (
            <>
              {members.map((member) => (
                <MemberRow
                  actions={manage && !member.isYou ? (
                    <CardMenu
                      items={[
                        ...(capabilities.editorAccess && agency.setEditorAccess && member.role === "editor" ? [
                          { label: "Manage site access", icon: <PencilLineIcon aria-hidden="true" size={13} />, onSelect: () => accessDialog.show(member) }
                        ] : []),
                        { label: "Change role", icon: <UserCircleIcon aria-hidden="true" size={13} />, onSelect: () => setRoleFor(member) },
                        { label: `Remove from ${workspaceName}…`, icon: <TrashIcon aria-hidden="true" size={13} />, danger: true, onSelect: () => remove.show(member) }
                      ]}
                      label={`${member.name} actions`}
                      triggerRef={focus.trigger(member.id)}
                    />
                  ) : null}
                  detail={lastActiveLabel(member.lastActiveAt)}
                  highlighted={roleFor?.id === member.id}
                  key={member.id}
                  name={member.name}
                  role={"access" in member && member.access ? "Editor · Limited" : roleLabel(member.role)}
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
                <InvitationRow
                  detail={"access" in invitation && invitation.access ? "Selected sites" : "—"}
                  invitation={invitation}
                  key={invitation.id}
                  onCopy={invitationToasts.copyLink}
                  onResend={resend}
                  onRevoke={revoke.show}
                  triggerRef={focus.trigger(invitation.id)}
                />
              ))}
            </>
          ) : Array.from({ length: 4 }, (_, index) => <MemberRowSkeleton key={index} />)}
        </MemberTable>
      )}

      {manage && capabilities.editorAccess && agency.setEditorAccess && accessDialog.subject ? (
        <EditorAccessDialog
          key={`access-${key}-${accessDialog.key}`}
          current={accessDialog.subject.access ?? null}
          name={accessDialog.subject.name}
          options={workspace}
          open={accessDialog.open}
          onClose={accessDialog.hide}
          onFailure={(error, retry) => failed("Site access couldn’t be saved", error, retry, KEPT_COPY)}
          save={async access => {
            if (!accessDialog.subject || !agency.setEditorAccess) return;
            await agency.setEditorAccess(key, accessDialog.subject.id, access);
            settled("Site access couldn’t be saved");
            reload();
          }}
        />
      ) : null}
      {manage ? (
        <RoleMenu
          anchor={roleAnchor}
          label={roleFor ? `${roleFor.name}’s role` : "Role"}
          onClose={() => setRoleFor(undefined)}
          onSelect={(role) => roleFor && void changeRole(roleFor, role)}
          open={Boolean(roleFor)}
          options={roleOptions}
          value={roleFor?.role}
        />
      ) : null}

      {canInvite ? (
        <InviteMemberDialog
          accessOptions={capabilities.editorAccess ? workspace : undefined}
          invite={async (input) => {
            const sent = await agency.inviteMember(key, input);
            settled("Invitation couldn’t be sent");
            invitationToasts.sent(input.email, sent, { title: `Invitation sent to ${input.email}`, description: memberInvitationSentCopy(workspaceName, input.role) });
            reload();
          }}
          key={`invite-${key}-${invite.key}-${capabilities.editorAccess}`}
          onClose={invite.hide}
          onFailure={(_email, error, retry) => failed("Invitation couldn’t be sent", error, retry, KEPT_COPY)}
          open={invite.open}
          workspaceName={workspaceName}
        />
      ) : null}
      {manage ? (
        <ConfirmDialog
          confirmLabel={`Remove from ${workspaceName}`}
          description={removeMemberCopy(workspace.sites.length)}
          onConfirm={() => remove.subject && void removeMember(remove.subject)}
          onOpenChange={(open) => !open && remove.hide()}
          open={remove.open}
          title={`Remove ${remove.subject?.name ?? "them"} from ${workspaceName}?`}
        />
      ) : null}
      {canInvite ? (
        <ConfirmDialog
          confirmLabel="Revoke invitation"
          description="The link in their email stops working. You can invite them again later."
          onConfirm={() => revoke.subject && void revokeInvitation(revoke.subject)}
          onOpenChange={(open) => !open && revoke.hide()}
          open={revoke.open}
          title={`Revoke the invitation to ${revoke.subject?.email ?? "them"}?`}
        />
      ) : null}
    </>
  );
}
