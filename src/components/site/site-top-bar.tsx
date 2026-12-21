import { useEffect, useId, useRef, type ReactNode } from "react";
import { CaretDownIcon, CheckIcon, DotsThreeIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import type { AuthUser } from "@three-acts/sdk/auth";
import { cn } from "../../lib/class-names";
import { Bar, Button, focusRing, IconButton, Logo, menuItemClass, MenuPopup, SegmentedControl, SegmentedControlItem, segmentActiveClass, segmentItemClass, Tooltip } from "../atoms";
import { useCmsConnection } from "../../cms/backend-context";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { DashboardIcon } from "../dashboard/dashboard-icon";
import { DashboardAccountMenu } from "../dashboard/dashboard-account-menu";
import { PublishReview, type PublishDestination } from "../workspace/publish-review";
import type { LocalReviewActions } from "../workspace/local-publish-review";
import { SiteSwitcher, type SiteSwitcherProps } from "./site-switcher";
import { PREVIEW_DEVICES, OTHER_PREVIEW_WIDTHS, type PreviewWidth } from "./preview-widths";

type SiteTopBarProps = {
  localReview?: LocalReviewActions;
  onSignOut: () => Promise<void>;
  onOpenRecord: (collectionId: string, recordId: string) => void;
  /** The brand mark goes back to the workspace's sites. */
  onOpenWorkspace?: () => void;
  /** Null in edit mode; the width the site preview shows otherwise. */
  preview: PreviewWidth | null;
  preparingPreview: boolean;
  pageControls?: ReactNode;
  onPreviewChange: (preview: PreviewWidth | null) => void;
  switcher?: Omit<SiteSwitcherProps, "site" | "workspaceName" | "disabled">;
  user: AuthUser;
};

function publishDestinations({ info, infoState }: Pick<ReturnType<typeof useSitePublishing>, "info" | "infoState">): PublishDestination[] {
  const waiting = infoState === "loading" ? "Checking addresses…" : infoState === "error" ? "Unable to check addresses" : undefined;
  const staging = info?.destinations?.staging;
  const production = info?.destinations?.production;
  const primary = info?.domains.find((domain) => domain.primary && !domain.redirectTo);
  return [
    {
      id: "staging", label: "Staging", url: staging ?? undefined,
      disabledReason: staging ? undefined : waiting ?? "Staging isn’t connected"
    },
    {
      id: "production", label: "Production", url: production ?? undefined,
      disabledReason: production ? undefined : waiting ?? (!primary ? "Connect a custom domain" :
        primary.status === "valid" ? "Production publishing isn’t connected" : "Verify your custom domain")
    }
  ];
}

/**
 * The top bar of a site. Edit: the workspace / site switcher on the left.
 * Preview: the device widths instead. Right: Preview, Publish and the account.
 */
export function SiteTopBar({ localReview, onOpenRecord, onOpenWorkspace, onPreviewChange, onSignOut, pageControls, preparingPreview, preview, switcher, user }: SiteTopBarProps) {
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
          preview ? (
            <DeviceWidths onChange={onPreviewChange} value={preview} />
          ) : site && workspace && switcher ? (
            <SiteSwitcher {...switcher} disabled={running !== null} site={site} workspaceName={workspace.name} />
          ) : site ? (
            <span className="truncate px-2 font-medium text-cms-text">{site.name}</span>
          ) : null
        }
        end={
          <>
            <Tooltip content={preview ? "Back to editing" : preparingPreview ? "Saving edits…" : "Preview the site"}>
              <IconButton
                aria-label={preview ? "Back to editing" : preparingPreview ? "Saving edits for preview" : "Preview"}
                aria-pressed={preview !== null}
                className={cn(!preview && "bg-transparent shadow-none hover:bg-cms-surface")}
                disabled={preparingPreview}
                onClick={() => onPreviewChange(preview ? null : PREVIEW_DEVICES[0])}
              >
                {preparingPreview ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} /> : <DashboardIcon name="play" />}
              </IconButton>
            </Tooltip>
            <Button
              aria-label={isPublishing ? "Publishing site" : "Publish site"}
              className="group"
              disabled={running !== null}
              ref={publishTrigger}
              render={<Popover.Trigger id={publishTriggerId} />}
            >
              {isPublishing ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={12} /> : null}
              {isPublishing ? "Publishing…" : "Publish"}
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
        onOpenRecord={onOpenRecord}
        mode={review.mode}
        onClose={closeReview}
        onConfirm={(count, records, targets) => {
          closeReview();
          if (review.mode === "deployment") rebuild(targets);
          else publish(count, records, targets);
        }}
        open={review.open}
      />
    </Popover.Root>
  );
}

/** Desktop, tablet and mobile widths, "…" for another, and the width in use. */
function DeviceWidths({ onChange, value }: { onChange: (width: PreviewWidth) => void; value: PreviewWidth }) {
  const device = PREVIEW_DEVICES.find((option) => option.width === value.width);
  return (
    <div className="flex items-center gap-3">
      <SegmentedControl aria-label="Preview width" onValueChange={(id) => onChange(PREVIEW_DEVICES.find((option) => option.id === id) ?? PREVIEW_DEVICES[0])} value={device?.id ?? null}>
        {PREVIEW_DEVICES.map((option) => (
          <SegmentedControlItem icon={<DashboardIcon name={option.icon} />} key={option.id} label={`${option.label}, ${option.width} px`} value={option.id} />
        ))}
        <Menu.Root>
          <Tooltip content="Other widths">
            <Menu.Trigger aria-label="Other widths" className={cn(segmentItemClass, !device && segmentActiveClass, "data-popup-open:text-cms-text")}>
              <DotsThreeIcon aria-hidden="true" size={14} />
            </Menu.Trigger>
          </Tooltip>
          <MenuPopup align="start" className="min-w-36" sideOffset={6}>
            <Menu.RadioGroup onValueChange={(width: number) => onChange({ id: "other", width })} value={value.width}>
              {OTHER_PREVIEW_WIDTHS.map((width) => (
                <Menu.RadioItem className={cn(menuItemClass, "justify-between gap-3")} closeOnClick key={width} value={width}>
                  {width} px
                  <Menu.RadioItemIndicator className="text-cms-accent"><CheckIcon aria-hidden="true" size={13} /></Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </MenuPopup>
        </Menu.Root>
      </SegmentedControl>
      <span className="tabular-nums text-cms-subtle">{value.width} px</span>
    </div>
  );
}
