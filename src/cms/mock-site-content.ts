import { conflict, invalid, notFound } from "@three-acts/authoring/agency";
import type { SiteContentClient } from "./site-content-client";
import { definitionsProblem, normalizeAddress, recipientsProblem, type SeenForm, type SiteFormSettings } from "./site-forms";
import { emptyFieldMessage, paragraphsMessage, schemaChangeProblem, valueChecks } from "./site-schema";
import { MOCK_FORM_INBOX_KEY, mockSetting } from "./mock-faults";
import { mockSiteContent, saveMockSiteContent } from "./mock-site-store";

type Right = "manageCollections" | "manageSites";
type Options = {
  /** Throws unless the signed-in person has the right and the site exists. */
  authorize: (key: string, siteSlug: string, right: Right) => void;
  settle: <T>(work: () => T) => Promise<T>;
};

function formSettings(seen: SeenForm[]): SiteFormSettings {
  const { recipients, ...forms } = mockSiteContent().forms;
  return {
    ...forms,
    recipients: recipients ?? { default: [], forms: {} },
    ...(!recipients && mockSetting(MOCK_FORM_INBOX_KEY) === "1" ? { environmentInbox: true as const } : {}),
    seen
  };
}

/** `/schema`, `/forms` and `/usage` in memory, with the API's own refusals. */
export function createMockSiteContent({ authorize, settle }: Options): SiteContentClient {
  // The sample records are a large download, and only these calls need them.
  const records = () => import("./mock-adapter");

  return {
    schema: (key, siteSlug) => settle(() => {
      authorize(key, siteSlug, "manageCollections");
      return mockSiteContent().schema;
    }),
    async updateSchema(key, siteSlug, expectedVersion, collections) {
      const { mockFieldValues } = await records();
      return settle(() => {
        authorize(key, siteSlug, "manageCollections");
        const current = mockSiteContent().schema;
        if (expectedVersion !== current.version) throw conflict("schema_changed", "Reload the site schema before editing.");
        const problem = schemaChangeProblem(current.collections, collections);
        if (problem) throw invalid("collections", problem);
        for (const { collectionId, field, needs } of valueChecks(current.collections, collections)) {
          const { empty, paragraphs } = mockFieldValues(collectionId, field.key);
          if (needs === "single-line" && paragraphs) throw conflict("text_has_paragraphs", paragraphsMessage(field.label));
          if (needs === "filled" && empty) throw conflict("field_is_empty", emptyFieldMessage(field.label));
        }
        saveMockSiteContent({ schema: { version: current.version + 1, collections } });
        return mockSiteContent().schema;
      });
    },
    async removeFromSchema(key, siteSlug, removal) {
      const { mockFieldInUse } = await records();
      return settle(() => {
        authorize(key, siteSlug, "manageCollections");
        const { version, collections } = mockSiteContent().schema;
        if (removal.expectedVersion !== version) throw conflict("schema_changed", "Reload the site schema before editing.");
        const target = collections.find(({ id }) => id === removal.collectionId);
        if (!target) throw notFound("Custom collection not found.");
        const fieldKey = removal.kind === "field" ? removal.fieldKey : undefined;
        if (fieldKey !== undefined && !target.fields.some((field) => field.key === fieldKey)) throw notFound("Custom field not found.");
        const next = fieldKey === undefined ? collections.filter((collection) => collection !== target)
          : collections.map((collection) => collection === target ? { ...target, fields: target.fields.filter((field) => field.key !== fieldKey) } : collection);
        if (fieldKey === undefined && next.some(({ fields }) => fields.some((field) => field.collectionId === target.id))) {
          throw conflict("schema_reference", "Remove references to this collection first.");
        }
        if (mockFieldInUse(target.id, fieldKey)) {
          throw conflict("schema_in_use", "Empty the collection or clear all draft and live field values before removal.");
        }
        saveMockSiteContent({ schema: { version: version + 1, collections: next } });
        return mockSiteContent().schema;
      });
    },
    async forms(key, siteSlug) {
      const { mockSeenForms } = await records();
      return settle(() => {
        authorize(key, siteSlug, "manageSites");
        return formSettings(mockSeenForms());
      });
    },
    async updateForms(key, siteSlug, { expectedVersion, definitions, recipients }) {
      const { mockSeenForms } = await records();
      return settle(() => {
        authorize(key, siteSlug, "manageSites");
        const current = mockSiteContent().forms;
        if (expectedVersion !== current.version) throw conflict("forms_changed", "Reload the form settings before editing.");
        const problem = definitions && definitionsProblem(definitions, current.definitions);
        if (problem) throw invalid("definitions", problem);
        const seen = mockSeenForms();
        const used = definitions && current.definitions.find(({ id }) => !definitions.some((form) => form.id === id) && seen.some((form) => form.id === id));
        if (used) throw conflict("form_in_use", `“${used.label}” still has messages. Delete them first.`);
        const refusal = recipients && recipientsProblem(recipients);
        if (refusal) throw invalid(refusal.field, refusal.message);
        const normalize = (list: string[]) => list.map(normalizeAddress);
        saveMockSiteContent({ forms: {
          version: current.version + 1,
          definitions: definitions ?? current.definitions,
          recipients: recipients ? {
            default: normalize(recipients.default),
            forms: Object.fromEntries(Object.entries(recipients.forms).map(([id, list]) => [id, normalize(list)]))
          } : current.recipients
        } });
        return formSettings(seen);
      });
    },
    async usage(key, siteSlug) {
      const { mockUsage } = await records();
      return settle(() => {
        authorize(key, siteSlug, "manageSites");
        return mockUsage();
      });
    }
  };
}

