import type { ClientSite } from "../cms/resolve-backend";

const imagePath = "/three-acts-thumbnail.jpg";
const managedOrigin = /^https:\/\/[a-z0-9-]+\.vercel\.app$/;

// Main comes from the directory. Only administrators who received a staging
// binding can switch to that project's build. Leave custom image URLs intact.
export function siteThumbnail(site: ClientSite, showStaging: boolean, refresh: number) {
  const stage = site.hosting?.state === "ready" ? site.hosting.stagingUrl : undefined;
  const stagingUrl = stage && managedOrigin.test(stage) ? stage : undefined;
  const staging = showStaging && !!stagingUrl;
  const url = staging ? stagingUrl + imagePath : site.previewImageUrl;
  const generated = !!url && url.endsWith(imagePath) && managedOrigin.test(url.slice(0, -imagePath.length));
  return {
    src: generated && refresh ? url + "?v=" + refresh : url,
    siteUrl: staging ? stagingUrl : site.siteUrl,
    staging, canSwitch: !!stagingUrl, generated
  };
}
