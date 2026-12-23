/** Requests where the API sets something up with a provider or installs a shop, so they get longer than an ordinary save. */
export function isSetupRequest(path: string, method = "GET"): boolean {
  if (method === "POST") return /^\/cms\/agency\/workspaces\/[^/]+\/sites(\/availability|\/[^/]+\/(provision|duplicate))?$/.test(path);
  return method === "PATCH" && /^\/cms\/agency\/workspaces\/[^/]+\/sites\/[^/]+\/features$/.test(path);
}
