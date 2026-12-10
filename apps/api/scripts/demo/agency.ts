import { emptyAgency, type Activity, type AgencyDocument, type Invitation, type Person, type Site, type Workspace, type WorkspaceRole } from "@three-acts/agency";

/**
 * The demo agency: its team across every role, four client workspaces of
 * different sizes (one with a brand-new empty site), pending and expired
 * invitations, and recent activity for the notifications menu. People are
 * fictional and use the reserved `.example` domain.
 */

export const DEMO_PEOPLE = {
  cameron: { id: "person-cameron", name: "Cameron Cole", email: "cameron@studio.example" },
  ama: { id: "person-ama", name: "Ama Mensah", email: "ama@studio.example" },
  sofia: { id: "person-sofia", name: "Sofia Marin", email: "sofia@studio.example" },
  tom: { id: "person-tom", name: "Tom Becker", email: "tom@studio.example" },
  jonah: { id: "person-jonah", name: "Jonah Park", email: "jonah@studio.example" },
  hannah: { id: "person-hannah", name: "Hannah Reid", email: "hannah@cedarhouse.example" },
  daniel: { id: "person-daniel", name: "Daniel Okoye", email: "daniel@cedarhouse.example" },
  lena: { id: "person-lena", name: "Lena Fischer", email: "lena@cedarhouse.example" },
  oskar: { id: "person-oskar", name: "Oskar Lund", email: "oskar@fieldwork.example" },
  grace: { id: "person-grace", name: "Grace Whitfield", email: "grace@northline.example" },
  mateo: { id: "person-mateo", name: "Mateo Ruiz", email: "mateo@northline.example" }
} as const;

type PersonKey = keyof typeof DEMO_PEOPLE;

/** Where the dashboard's site previews and workspace logos are served from. */
export const agencyAssetPath = {
  logo: (workspace: string) => `_agency/logos/${workspace}-demo.svg`,
  preview: (workspace: string, site: string) => `_agency/previews/${workspace}-${site}.png`
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function demoAgency(now: Date, passwordHash: string): AgencyDocument {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const later = (ms: number) => new Date(now.getTime() + ms).toISOString();
  const doc = emptyAgency({ name: "Three Acts Studio", replyTo: "hello@studio.example", teamDomains: ["studio.example"], clientsCanInvite: true });

  const lastActive: Record<PersonKey, number | undefined> = {
    cameron: 4 * MINUTE, ama: 3 * HOUR, sofia: 26 * HOUR, tom: 2 * DAY, jonah: 9 * DAY,
    hannah: 50 * MINUTE, daniel: 5 * HOUR, lena: 20 * HOUR, oskar: 3 * DAY, grace: 2 * HOUR, mateo: 30 * HOUR
  };
  doc.people = (Object.keys(DEMO_PEOPLE) as PersonKey[]).map((key, index): Person => ({
    ...DEMO_PEOPLE[key],
    passwordHash,
    createdAt: ago((400 - index * 25) * DAY),
    ...(lastActive[key] === undefined ? {} : { lastActiveAt: ago(lastActive[key]!) })
  }));
  doc.team = [
    { personId: DEMO_PEOPLE.cameron.id, role: "owner", joinedAt: ago(400 * DAY) },
    { personId: DEMO_PEOPLE.ama.id, role: "admin", joinedAt: ago(375 * DAY) },
    { personId: DEMO_PEOPLE.sofia.id, role: "editor", joinedAt: ago(350 * DAY) },
    { personId: DEMO_PEOPLE.tom.id, role: "editor", joinedAt: ago(325 * DAY) },
    { personId: DEMO_PEOPLE.jonah.id, role: "editor", joinedAt: ago(40 * DAY) }
  ];

  const site = (workspace: string, slug: string, name: string, createdDaysAgo: number, siteUrl?: string): Site => ({
    slug,
    name,
    ...(siteUrl ? { siteUrl, previewImageUrl: `/api/uploads/${agencyAssetPath.preview(workspace, slug)}` } : {}),
    createdAt: ago(createdDaysAgo * DAY)
  });
  const member = (key: PersonKey, role: WorkspaceRole, addedDaysAgo: number, addedBy?: PersonKey) => ({
    personId: DEMO_PEOPLE[key].id,
    role,
    addedAt: ago(addedDaysAgo * DAY),
    ...(addedBy ? { addedBy: DEMO_PEOPLE[addedBy].id } : {})
  });
  const workspace = (key: string, name: string, createdDaysAgo: number, sites: Site[], members: Workspace["members"]): Workspace => ({
    key,
    slug: key,
    name,
    logoUrl: `/api/uploads/${agencyAssetPath.logo(key)}`,
    createdAt: ago(createdDaysAgo * DAY),
    sites,
    members,
    retiredSiteSlugs: []
  });

  doc.workspaces = [
    workspace("cedar-house", "Cedar House", 380, [
      site("cedar-house", "main", "Main website", 380, "https://cedarhouse.example"),
      site("cedar-house", "journal", "Journal", 200, "https://journal.cedarhouse.example"),
      // Brand new and empty: the first-run state of a site.
      { slug: "wholesale", name: "Wholesale", createdAt: ago(40 * MINUTE) }
    ], [
      member("hannah", "admin", 380),
      member("daniel", "editor", 370, "hannah"),
      member("lena", "editor", 6, "hannah"),
      member("tom", "editor", 300, "ama")
    ]),
    workspace("fieldwork-studio", "Fieldwork Studio", 260, [
      site("fieldwork-studio", "main", "Main website", 260, "https://fieldwork.example")
    ], [
      member("oskar", "admin", 260),
      member("sofia", "editor", 250, "ama")
    ]),
    workspace("northline-goods", "Northline Goods", 330, [
      site("northline-goods", "main", "Main website", 330, "https://northline.example"),
      site("northline-goods", "spring-launch", "Spring launch", 12, "https://spring.northline.example")
    ], [
      member("grace", "admin", 330),
      member("mateo", "editor", 320, "grace"),
      member("tom", "editor", 1, "ama")
    ]),
    workspace("three-acts", "Three Acts", 400, [
      site("three-acts", "main", "Main website", 400, "https://threeacts.dev")
    ], [
      member("sofia", "editor", 350, "cameron"),
      member("jonah", "editor", 40, "cameron")
    ])
  ];

  const invitation = (id: string, email: string, target: Invitation["target"], by: PersonKey, sentDaysAgo: number): Invitation => ({
    id,
    email,
    target,
    invitedBy: DEMO_PEOPLE[by].id,
    createdAt: ago(sentDaysAgo * DAY),
    sentAt: ago(sentDaysAgo * DAY),
    expiresAt: later((14 - sentDaysAgo) * DAY),
    nonce: `demo-${id}`
  });
  doc.invitations = [
    invitation("inv-priya", "priya@studio.example", { kind: "team", role: "editor", workspaceKeys: ["cedar-house", "northline-goods"] }, "cameron", 2),
    invitation("inv-rafael", "rafael@studio.example", { kind: "team", role: "admin", workspaceKeys: [] }, "ama", 0.2),
    invitation("inv-marco", "marco@cedarhouse.example", { kind: "workspace", workspaceKey: "cedar-house", role: "editor" }, "hannah", 1),
    invitation("inv-felix", "felix@northline.example", { kind: "workspace", workspaceKey: "northline-goods", role: "admin" }, "grace", 12),
    // Sent sixteen days ago: past the 14-day limit.
    invitation("inv-nina", "nina@fieldwork.example", { kind: "workspace", workspaceKey: "fieldwork-studio", role: "editor" }, "oskar", 16)
  ];

  const activity = (index: number, at: number, kind: Activity["kind"], actor: PersonKey, workspaceKey: string, extra: Partial<Pick<Activity, "siteSlug" | "subjectId">> = {}): Activity => ({
    id: `act-demo-${index}`,
    at: ago(at),
    kind,
    actorId: DEMO_PEOPLE[actor].id,
    workspaceKey,
    ...extra
  });
  doc.activity = [
    activity(1, 40 * MINUTE, "site_added", "ama", "cedar-house", { siteSlug: "wholesale" }),
    activity(2, 55 * MINUTE, "site_published", "hannah", "cedar-house", { siteSlug: "main" }),
    activity(3, 2 * HOUR, "site_published", "grace", "northline-goods", { siteSlug: "main" }),
    activity(4, 20 * HOUR, "workspace_access_granted", "ama", "northline-goods", { subjectId: DEMO_PEOPLE.tom.id }),
    activity(5, 26 * HOUR, "site_published", "sofia", "fieldwork-studio", { siteSlug: "main" }),
    activity(6, 6 * DAY, "invitation_accepted", "lena", "cedar-house", { subjectId: DEMO_PEOPLE.hannah.id }),
    activity(7, 8 * DAY, "site_published", "mateo", "northline-goods", { siteSlug: "spring-launch" }),
    activity(8, 12 * DAY, "site_added", "grace", "northline-goods", { siteSlug: "spring-launch" }),
    activity(9, 15 * DAY, "site_published", "daniel", "cedar-house", { siteSlug: "journal" }),
    activity(10, 40 * DAY, "invitation_accepted", "jonah", "three-acts", { subjectId: DEMO_PEOPLE.cameron.id })
  ];
  doc.readMarkers = { [DEMO_PEOPLE.cameron.id]: ago(3 * HOUR), [DEMO_PEOPLE.hannah.id]: ago(DAY) };
  return doc;
}
