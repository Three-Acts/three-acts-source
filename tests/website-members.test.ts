import assert from "node:assert/strict";
import test from "node:test";
import { currentRoles, saveMembership, searchMembers, type MemberDirectory, type WebsiteMember } from "../src/cms/member-access.ts";

const member: WebsiteMember = {
  id: "sam", name: "Sam Jacobs", email: "sj@example.org", status: "active", suspended: false, version: 4,
  roles: ["intermediate"], effectiveRoles: ["beginner", "intermediate", "paid"]
};
const directory: MemberDirectory = {
  configured: true, policyVersion: 3,
  roles: [{ id: "intermediate", label: "Intermediate" }],
  roleLabels: { beginner: "Beginner", intermediate: "Intermediate", paid: "Workshop attendee" },
  members: [member]
};

test("member search finds inherited and paid role names, accounts and emails", () => {
  for (const term of ["  BEg ", "Workshop", "JACOBS", "sj@"]) {
    assert.deepEqual(searchMembers(directory, term, "active"), [member]);
  }
  assert.deepEqual(searchMembers(directory, "Workshop", "invited"), []);
  assert.deepEqual(searchMembers(directory, "paid", "all"), []);
});

test("an invitation, disabled account or suspension confers no current role", () => {
  for (const status of ["disabled", "invited", "suspended"] as const) {
    const person = { ...member, status: status === "suspended" ? member.status : status, suspended: status === "suspended" };
    assert.deepEqual(currentRoles(person, directory), []);
    const list = { ...directory, members: [person] };
    assert.deepEqual(searchMembers(list, "Sam", status), [person]);
    assert.deepEqual(searchMembers(list, "Workshop", "all"), []);
    assert.deepEqual(searchMembers(list, "Sam", "active"), []);
  }
});

test("suspending someone preserves direct roles without copying paid access or stale rule changes", async () => {
  let sent: unknown;
  await saveMembership(async <T>(path: string, init?: RequestInit) => {
    assert.equal(path, "/cms/members");
    assert.equal(init?.method, "PATCH");
    sent = JSON.parse(String(init?.body));
    return { saved: true } as T;
  }, directory, member, member.roles, true);
  assert.deepEqual(sent, {
    id: "sam", roles: ["intermediate"], suspended: true, version: 4, policyVersion: 3
  });
});
