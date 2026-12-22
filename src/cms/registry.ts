import { collectionRegistry as pinned, type CmsField } from "@three-acts/authoring/cms";

// Mock sites use the pinned schema until the next authoring release. REST sites
// get the available fields from their own API, including any older deployments.
const siteControls: CmsField[] = [
  { key: "analyticsPaused", type: "boolean", label: "Pause analytics", helpText: "Stop tracking after publishing. Keep the provider and ID for later." },
  { key: "blockAiSearch", type: "boolean", label: "Block AI search crawlers", helpText: "Ask ChatGPT Search and Claude Search to skip this site in robots.txt. Other search engines keep their own settings." },
  { key: "blockAiTraining", type: "boolean", label: "Block AI training crawlers", helpText: "Disallow GPTBot, ClaudeBot and Google-Extended in robots.txt. Google-Extended also controls some Gemini uses." },
  { key: "hideLlmsTxt", type: "boolean", label: "Disable llms.txt", helpText: "Omit the public guide to indexable pages. This file helps AI tools discover content and does not enforce crawler access." }
];

const added: Record<string, CmsField[]> = {
  "site-settings": siteControls,
  orders: [{ key: "testPayment", type: "boolean", label: "Test payment", readOnly: true, helpText: "Paid in the provider’s test mode. No money was taken, and sales totals leave it out." }]
};

export const collectionRegistry = pinned.map(collection => !added[collection.id] ? collection : {
  ...collection,
  fields: [...collection.fields, ...added[collection.id].filter(field => !collection.fields.some(({ key }) => key === field.key))]
});
