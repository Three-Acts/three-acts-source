import type { CmsBackend, CmsDataAdapter, CmsPeopleAdapter, CmsPublishingAdapter, CmsStorageAdapter } from "./types";

// The mock adapter carries the whole seed dataset; loading it on first use
// keeps it out of the main bundle whenever the REST backend is selected.
let loaded: Promise<CmsBackend> | null = null;

function loadMockBackend(): Promise<CmsBackend> {
  // A download that failed is not kept: the next call asks again.
  loaded ??= import("./mock-adapter").then((module) => module.mockCmsBackend, (error: unknown) => { loaded = null; throw error; });
  return loaded;
}

// Preserve optional methods. Publishing and inbox controls use the presence
// of a method to decide whether this backend supports the action.
function forward<TAdapter extends object>(pick: (backend: CmsBackend) => TAdapter, methods: { [K in keyof TAdapter]: true }): TAdapter {
  return Object.fromEntries(
    Object.keys(methods).map((method) => [method, async (...args: unknown[]) => {
      const adapter = pick(await loadMockBackend());
      return (adapter[method as keyof TAdapter] as (...methodArgs: unknown[]) => unknown)(...args);
    }])
  ) as TAdapter;
}

/** The in-memory mock backend, loaded on its first call. Same contract as `mockCmsBackend`. */
export const lazyMockCmsBackend: CmsBackend = {
  name: "mock",
  data: forward<CmsDataAdapter>((backend) => backend.data, {
    listCollections: true,
    listRecords: true,
    getRecord: true,
    createRecord: true,
    saveRecord: true,
    deleteRecord: true,
    importRecords: true,
    importUpdates: true,
    publishQueued: true,
    setPublishStatus: true
  }),
  storage: forward<CmsStorageAdapter>((backend) => backend.storage, { uploadAsset: true }),
  // The mock always has people; `!` keeps the forwarder's shape.
  people: forward<CmsPeopleAdapter>((backend) => backend.people!, { listPeople: true, getPerson: true, deletePerson: true, reviewCustomerData: true, personAction: true, importPeople: true, invitePeople: true }),
  publishing: forward<CmsPublishingAdapter>((backend) => backend.publishing!, {
    get: true,
    branches: true,
    setBranch: true,
    addDomain: true,
    domainAction: true,
    removeDomain: true,
    deploy: true,
    deployStatus: true
  })
};
