import { useCallback, useEffect, useState } from "react";
import { useCmsConnection } from "../../cms/backend-context";
import type { SiteConfig } from "../../cms/site-config";
import { EmailSettings } from "./email-settings";
import { SettingsLoadState, SettingsShell } from "./settings-shell";
import { ShopSettings } from "./shop-settings";
import type { ConfigChanges } from "./use-config-form";

type Loaded = { status: "loading" | "failed" } | { status: "ready"; config: SiteConfig };
const PAGES = { shop: { title: "Shop", name: "Shop settings" }, emails: { title: "Emails", name: "Email settings" } };

/** Settings that belong to the site itself. They apply once they're saved, without a publish. */
export function ConfigPage({ onDirtyChange, page }: { onDirtyChange: (dirty: boolean) => void; page: keyof typeof PAGES }) {
  const { agency, site, workspace } = useCmsConnection();
  const key = workspace?.key ?? "";
  const slug = site?.slug ?? "";
  const [state, setState] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    agency?.siteConfig(key, slug, controller.signal).then(
      (config) => { if (!controller.signal.aborted) setState({ status: "ready", config }); },
      () => { if (!controller.signal.aborted) setState({ status: "failed" }); }
    );
    return () => controller.abort();
  }, [agency, attempt, key, slug]);

  const load = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((count) => count + 1);
  }, []);
  const { name, title } = PAGES[page];

  if (state.status !== "ready" || !agency) {
    return <SettingsShell title={title}><SettingsLoadState failed={state.status === "failed"} name={name} onRetry={load} /></SettingsShell>;
  }

  async function save(changes: ConfigChanges) {
    const config = await agency!.updateSiteConfig(key, slug, { expectedVersion: version, ...changes });
    setState({ status: "ready", config });
    return config;
  }
  const { config } = state;
  const { version } = config;
  const Page = page === "shop" ? ShopSettings : EmailSettings;
  return <Page config={config} onDirtyChange={onDirtyChange} onReload={load} save={save} />;
}
