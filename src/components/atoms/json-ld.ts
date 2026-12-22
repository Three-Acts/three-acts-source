import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";

const properties = [
  "@context", "@type", "@id", "@graph", "@language", "name", "description", "url", "image", "logo", "sameAs",
  "headline", "author", "publisher", "datePublished", "dateModified", "mainEntity", "mainEntityOfPage",
  "acceptedAnswer", "text", "itemListElement", "position", "item", "address", "telephone", "email", "offers",
  "price", "priceCurrency", "availability", "brand", "sku", "aggregateRating", "review"
];
const types = [
  "WebPage", "WebSite", "Organization", "Person", "Article", "BlogPosting", "FAQPage", "Question", "Answer",
  "BreadcrumbList", "ListItem", "Product", "Offer", "LocalBusiness", "PostalAddress", "Event", "Service",
  "ContactPage", "AboutPage", "CollectionPage", "ImageObject", "VideoObject", "Review", "AggregateRating"
];

/** Suggest keys in objects and schema values in the corresponding properties.
 * Include any auto-closed quotes in the replacement, but preserve an existing colon. */
export function jsonLdCompletions({ state, pos, explicit }: CompletionContext): CompletionResult | null {
  const before = state.sliceDoc(Math.max(0, pos - 256), pos);
  const token = before.match(/"?([@\w.-]*)$/)?.[0] ?? "";
  if (!token && !explicit) return null;
  const prefix = before.slice(0, before.length - token.length).trimEnd();
  const property = /[,{]$/.test(prefix);
  const values = property ? properties : /"@type"\s*:$/.test(prefix) ? types
    : /"@context"\s*:$/.test(prefix) ? ["https://schema.org"] : null;
  if (!values) return null;
  const after = state.sliceDoc(pos, Math.min(state.doc.length, pos + 256));
  const suffix = after.match(/^[@\w.-]*"?/)?.[0] ?? "";
  const colon = property && !after.slice(suffix.length).trimStart().startsWith(":");
  return {
    from: pos - token.length,
    to: pos + suffix.length,
    filter: false,
    options: values.filter(label => label.toLowerCase().startsWith(token.replace(/^"/, "").toLowerCase())).map(label => ({
      label, type: property ? "property" : "type", apply: JSON.stringify(label) + (colon ? ": " : "")
    }))
  };
}
