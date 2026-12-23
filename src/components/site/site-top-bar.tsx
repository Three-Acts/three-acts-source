import { useEffect, useId, useRef, type ReactNode } from "react";
import { CaretDownIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import type { AuthUser } from "@three-acts/sdk/auth";
import { cn } from "../../lib/class-names";
import { Bar, Button, focusRing, IconButton, Logo, Tooltip } from "../atoms";
import { useCmsConnection } from "../../cms/backend-context";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { DashboardIcon } from "../dashboard/dashboard-icon";
import { DashboardAccountMenu } from "../dashboard/dashboard-account-menu";
import { PublishReview, type PublishDestination } from "../workspace/publish-review";
import type { LocalReviewActions } from "../workspace/local-publish-review";
import { SiteSwitcher, type SiteSwitcherProps } from "./site-switcher";

type SiteTopBarProps = {
  localReview?: LocalReviewActions;
  onSignOut: () => Promise<void>;
  onOpenRecord: (collectionId: string, recordId: string) => void;
  /** The brand mark goes back to the workspace's sites. */
  onOpenWorkspace?: () => void;
  deviceControls?: ReactNode;
  preparingPreview: boolean;
  pageControls?: ReactNode;
  onTogglePreview?: () => void;
  switcher?: Omit<SiteSwitcherProps, "site" | "workspaceName" | "disabled">;
  user: AuthUser;
};

function publishDestinations({ info, infoState }: Pick<ReturnType<typeof useSitePublishing>, "info" | "infoState">): PublishDestination[] {
  const waiting = infoState === "loading" ? "Checking addresses…" : infoState === "error" ? "Unable to check addresses" : undefined;
  const primary = info?.domains.find(domain => domain.primary && !domain.redirectTo);
  return (["staging", "production"] as const).map((id) => {
    const label = id === "staging" ? "Staging" : "Production";
    const url = info?.destinations?.[id] ?? undefined;
    const environment = info?.environments?.[id];
    const reason = id === "staging" ? "Staging isn’t connected"
      : !primary ? "Connect a custom domain"
      : primary.status === "valid" ? "Production publishing isn’t connected" : "Verify your custom domain";
    return {
      id, label, url, branch: environment?.branch ?? undefined,
      disabledReason: url ? undefined : waiting ?? environment?.issue ?? reason
    };
  });
}

/**
 * The top bar of a site. Edit: the workspace / site switcher on the left.
 * Preview: the device widths instead. Right: Preview, Publish and the account.
 */
export function SiteTopBar({ localReview, onOpenRecord, onOpenWorkspace, onTogglePreview, onSignOut, pageControls, preparingPreview, deviceControls, switcher, user }: SiteTopBarProps) {
  const { site, workspace } = useCmsConnection();
  const { closeReview, info, infoState, openReview, publish, rebuild, review, running } = useSitePublishing();
  const destinations = publishDestinations({ info, infoState });
  const publishTriggerId = useId();
  const isPublishing = running !== null;
  const publishTrigger = useRef<HTMLButtonElement>(null);
  const returnToPublish = useRef(false);
  useEffect(() => {
    if (!isPublishing) {
      if (returnToPublish.current && document.activeElement === document.body) publishTrigger.current?.focus();
      returnToPublish.current = false;
      return;
    }
    // The disabled trigger cannot take focus as the panel closes. Respect intervening work.
    returnToPublish.current = true;
    const leave = () => { returnToPublish.current = false; };
    document.addEventListener("pointerdown", leave);
    document.addEventListener("keydown", leave);
    return () => {
      document.removeEventListener("pointerdown", leave);
      document.removeEventListener("keydown", leave);
    };
  }, [isPublishing]);

  const preview = Boolean(deviceControls);
  const brand = <Logo alt="" />;

  return (
    // A retry opened from a toast anchors to the Publish button too.
    <Popover.Root
      open={review.open}
      onOpenChange={(open) => (open ? openReview("publish") : closeReview())}
      triggerId={publishTriggerId}
    >
      <Bar
        className="relative border-cms-line-strong bg-cms-bg"
        leading={
          onOpenWorkspace && workspace ? (
            <Tooltip content={`${workspace.name} sites`}>
              <button aria-label={`Back to ${workspace.name} sites`} className={cn("grid h-full w-9.25 place-items-center rounded-cms", focusRing)} disabled={running !== null} onClick={onOpenWorkspace} type="button">
                {brand}
              </button>
            </Tooltip>
          ) : (
            <span className="grid h-full w-9.25 place-items-center">{brand}</span>
          )
        }
        render={<header />}
        start={
          preview ? deviceControls : site && workspace && switcher ? (
            <SiteSwitcher {...switcher} disabled={running !== null} site={site} workspaceName={workspace.name} />
          ) : site ? (
            <span className="truncate px-2 font-medium text-cms-text">{site.name}</span>
          ) : null
        }
        end={
          <>
            <Tooltip content={preview ? "Back to editing" : preparingPreview ? "Saving edits…" : onTogglePreview ? "Preview the site" : "Loading the selected item…"}>
              <IconButton
                aria-label={preview ? "Back to editing" : preparingPreview ? "Saving edits for preview" : "Preview"}
                aria-pressed={preview}
                className={cn(!preview && "bg-transparent shadow-none hover:bg-cms-surface")}
                disabled={preparingPreview || !onTogglePreview}
                data-preview-toggle=""
                onClick={onTogglePreview}
              >
                {preparingPreview ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} /> : <DashboardIcon name="play" />}
              </IconButton>
            </Tooltip>
            <Button
              aria-label={running === "preview" ? "Building preview" : isPublishing ? "Publishing site" : "Publish site"}
              className="group"
              disabled={running !== null}
              focusableWhenDisabled
              ref={publishTrigger}
              render={<Popover.Trigger id={publishTriggerId} />}
            >
              {isPublishing ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={12} /> : null}
              {running === "preview" ? "Building preview…" : isPublishing ? "Publishing…" : "Publish"}
              <CaretDownIcon aria-hidden="true" className="transition-transform group-data-popup-open:rotate-180" size={13} />
            </Button>
            <DashboardAccountMenu email={user.email} name={user.name} onSignOut={onSignOut} />
          </>
        }
      >
        {pageControls ? (
          <div className="absolute left-1/2 flex w-80 -translate-x-1/2 items-center justify-center gap-1.5">
            {pageControls}
          </div>
        ) : null}
      </Bar>
      <PublishReview
        homepageSource={info?.homepageSource}
        localReview={info?.localSchedule ? localReview : undefined}
        destinations={destinations}
        initialTargets={review.initialTargets}
        items={review.items}
        onOpenRecord={onOpenRecord}
        mode={review.mode}
        onClose={closeReview}
        onConfirm={(changes, targets, scope) => {
          closeReview();
          if (review.mode === "deployment") rebuild(targets);
          else publish(changes, targets, scope);
        }}
        open={review.open}
      />
    </Popover.Root>
  );
}
