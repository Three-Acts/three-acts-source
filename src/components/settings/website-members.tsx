import { useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { currentRoles, memberStatus, saveMembership, searchMembers, type MemberDirectory, type WebsiteMember } from "../../cms/member-access";
import { cn } from "../../lib/class-names";
import { Avatar, Button, Checkbox, columnHeaderClass, Modal, ScrollArea, Section, StatusBadge, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { SiteList, SiteListTools } from "./site-list";

const statuses = {
  active: { label: "Active", tone: "success" },
  invited: { label: "Invited", tone: "pending" },
  disabled: { label: "Disabled", tone: "neutral" },
  suspended: { label: "Suspended", tone: "danger" }
} as const;
const filters = [{ value: "all", label: "All statuses" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label }))];
const row = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 @lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_6.5rem_4rem]";
const page = 50;

function MemberIdentity({ member }: { member: WebsiteMember }) {
  return (
    <div className="min-w-0 flex-1 wrap-anywhere">
      <p className="m-0 font-medium text-cms-text">{member.name || member.email}</p>
      {member.name && member.name !== member.email ? <p className="m-0 text-cms-muted">{member.email}</p> : null}
    </div>
  );
}

export function WebsiteMembers() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [limit, setLimit] = useState(page);
  const [selected, setSelected] = useState<WebsiteMember>();
  const toast = useToast();

  return (
    <SiteList<MemberDirectory> name="Website membership" path="/cms/members">
      {(directory, reload, denied, loading) => {
        const matches = searchMembers(directory, query, status);
        return (
          <>
            <SiteListTools
              count={matches.length === 1 ? "1 member" : `${matches.length} members`}
              label="Search name, email or role" loading={loading} options={filters} query={query} reload={reload} status={status}
              onQuery={value => { setQuery(value); setLimit(page); }}
              onStatus={value => { setStatus(value); setLimit(page); }}
            />
            <ScrollArea className="min-h-0 flex-1">
              {matches.length === 0 ? (
                <p className="m-0 p-6 text-center text-ui text-cms-muted">
                  {directory.members.length ? "No members match this search or filter." : "Members will appear here when they join or receive an invitation."}
                </p>
              ) : (
                <div aria-label="Website members" className="@container" role="table">
                  <div className={cn(columnHeaderClass, row, "@max-lg:sr-only")} role="row">
                    <span role="columnheader">Member</span>
                    <span role="columnheader">Current roles</span>
                    <span role="columnheader">Status</span>
                    <span role="columnheader"><span className="sr-only">Actions</span></span>
                  </div>
                  {matches.slice(0, limit).map(member => (
                    <div className={cn(row, "min-h-10 border-b border-cms-line py-2 text-ui text-cms-muted")} key={member.id} role="row">
                      <div className="flex min-w-0 items-center gap-2" role="cell">
                        <Avatar name={member.name} />
                        <MemberIdentity member={member} />
                      </div>
                      <span className="min-w-0 wrap-anywhere @max-lg:row-start-2" role="cell">
                        <span aria-hidden="true" className="@lg:hidden">Current roles · </span>
                        {currentRoles(member, directory).join(", ") || "None"}
                      </span>
                      <span className="@max-lg:justify-self-end" role="cell"><StatusBadge {...statuses[memberStatus(member)]} /></span>
                      <span className="flex justify-end" role="cell">
                        <Button aria-label={`Manage ${member.email}`} disabled={loading} focusableWhenDisabled onClick={() => setSelected(member)}>Manage</Button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {matches.length > limit ? <Button className="m-3" onClick={() => setLimit(count => count + page)}>Show more members</Button> : null}
            </ScrollArea>
            {selected ? (
              <AccessDialog
                directory={directory}
                member={selected}
                onClose={() => setSelected(undefined)}
                onDenied={denied}
                onRefresh={(saved) => {
                  setSelected(undefined);
                  if (saved) toast.push({ tone: "success", title: "Membership updated", duration: 4000 });
                  reload();
                }}
              />
            ) : null}
          </>
        );
      }}
    </SiteList>
  );
}

type AccessProps = {
  member: WebsiteMember;
  directory: MemberDirectory;
  onClose: () => void;
  onDenied: () => void;
  onRefresh: (saved: boolean) => void;
};

function AccessDialog({ directory, member, onClose, onDenied, onRefresh }: AccessProps) {
  const { apiFetch } = useCmsConnection();
  const [roles, setRoles] = useState(member.roles);
  const [suspended, setSuspended] = useState(member.suspended);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const changed = suspended !== member.suspended || roles.length !== member.roles.length || roles.some(id => !member.roles.includes(id));
  const action = suspended === member.suspended ? "Save changes" : suspended ? "Suspend access" : "Restore access";
  async function save() {
    if (!changed || saving || error || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    try {
      await saveMembership(apiFetch, directory, member, roles, suspended);
      onRefresh(true);
    } catch (cause) {
      const status = cause instanceof ApiRequestError ? cause.status : undefined;
      if (status === 401 || status === 403) return onDenied();
      setError(status === 409 || status === 404 || status === 400
        ? "This membership or the available roles changed. Reload the list and review the latest access."
        : "We couldn’t confirm the change. Reload the list to check this member’s access.");
      setSaving(false);
      submitting.current = false;
    }
  }
  if (error) {
    const refresh = () => onRefresh(false);
    return (
      <Modal className="w-110" footer={<Button onClick={refresh}>Reload members</Button>} onClose={refresh} open title="Review website access">
        <p role="alert" className="m-0 text-cms-danger">{error}</p>
      </Modal>
    );
  }
  return (
    <Modal
      bodyClassName="grid gap-4 p-4"
      className="w-110"
      footer={
        <>
          <Button disabled={saving} onClick={onClose}>Cancel</Button>
          <Button disabled={!changed || saving} focusableWhenDisabled onClick={() => void save()} variant="primary">{saving ? "Saving…" : action}</Button>
        </>
      }
      onClose={() => { if (!saving) onClose(); }}
      open
      title="Website access"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar name={member.name} size="md" />
        <MemberIdentity member={member} />
        <StatusBadge {...statuses[memberStatus(member)]} />
      </div>
      <Section inset={false} title="Current roles">
        <p className="m-0 wrap-anywhere">{currentRoles(member, directory).join(", ") || "None"}</p>
      </Section>
      {directory.roles.length ? (
        <Section inset={false} title="Assign directly">
          <p className="mb-2 text-cms-muted">Clearing a role removes the direct assignment. Another role or subscription may still give this member access.</p>
          <div className="divide-y divide-cms-line rounded-cms border border-cms-line-strong">
            {directory.roles.map(role => (
              <label key={role.id} className="flex items-center gap-2.5 px-3 py-2 hover:bg-cms-raised">
                <Checkbox
                  ariaLabel={role.label}
                  checked={roles.includes(role.id)}
                  className="shrink-0"
                  disabled={saving}
                  onChange={checked => setRoles(ids => checked ? [...ids, role.id] : ids.filter(id => id !== role.id))}
                />
                <span className="min-w-0 wrap-anywhere">{role.label}</span>
              </label>
            ))}
          </div>
        </Section>
      ) : null}
      <div className="grid gap-1">
        <Toggle checked={suspended} disabled={saving} label="Suspend membership" onChange={setSuspended} />
        <p className="m-0 text-cms-muted">Suspension blocks member content. Roles and billing stay in place.</p>
      </div>
    </Modal>
  );
}
