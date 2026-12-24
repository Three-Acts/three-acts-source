import { useEffect, useState, type ReactNode } from "react";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { ApiRequestError } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { Button, Input, Select, type SelectOption } from "../atoms";
import { SettingsLoadState } from "./settings-shell";

type ListProps<T> = {
  name: string;
  path: "/cms/members" | "/cms/activity" | "/cms/live";
  children: (data: T, reload: () => void, denied: () => void, loading: boolean) => ReactNode;
};

/** A refresh keeps the list in place for keyboard focus. A refusal clears it immediately. */
export function SiteList<T extends { configured: boolean }>({ name, path, children }: ListProps<T>) {
  const { apiFetch } = useCmsConnection();
  const [data, setData] = useState<T>();
  const [failure, setFailure] = useState<"denied" | "failed">();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const reload = () => {
    setLoading(true);
    setFailure(undefined);
    setAttempt(value => value + 1);
  };
  const denied = () => {
    setData(undefined);
    setFailure("denied");
  };
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch<T>(path, { signal, cache: "no-store" }).then(next => {
      if (signal.aborted) return;
      setData(next);
      setLoading(false);
    }, (error: unknown) => {
      if (signal.aborted) return;
      setData(undefined);
      setFailure(error instanceof ApiRequestError && [401, 403].includes(error.status ?? 0) ? "denied" : "failed");
      setLoading(false);
    });
    return () => controller.abort();
  }, [apiFetch, path, attempt]);

  if (failure === "denied") return <p role="alert" className="m-auto p-4 text-ui text-cms-muted">You no longer have access to this list.</p>;
  if (!data) return <SettingsLoadState failed={Boolean(failure)} name={name} onRetry={reload} />;
  if (!data.configured) return <p role="status" className="m-auto p-4 text-ui text-cms-muted">This website isn’t set up for {name.toLowerCase()} yet.</p>;
  return children(data, reload, denied, loading);
}

type ToolsProps = {
  filterLabel?: string;
  label: string;
  query: string;
  onQuery: (value: string) => void;
  options: SelectOption[];
  status: string;
  onStatus: (value: string) => void;
  count: string;
  loading: boolean;
  reload: () => void;
};

export function SiteListTools({ filterLabel = "Filter by status", label, query, onQuery, options, status, onStatus, count, loading, reload }: ToolsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-cms-line px-3 py-2">
      <Input aria-label={label} frameClassName="w-60 max-w-full" onValueChange={onQuery} placeholder={label} type="search" value={query} />
      <Select ariaLabel={filterLabel} className="w-32" onValueChange={onStatus} options={options} size="sm" value={status} />
      <span className="text-ui tabular-nums text-cms-muted" role="status">{loading ? "Refreshing…" : count}</span>
      <Button className="ml-auto" disabled={loading} focusableWhenDisabled onClick={reload}>
        <ArrowClockwiseIcon aria-hidden="true" size={14} /> Refresh
      </Button>
    </div>
  );
}
