import { useState, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "../../lib/class-names";
import { BareIconButton } from "./bare-icon-button";
import { Bar } from "./bar";
import { ScrollArea } from "./scroll-area";
import { popupClass } from "./styles";

type ModalProps = {
  children: ReactNode;
  className?: string;
  /** The scrolling body's padding and layout; 12px padding unless set. */
  bodyClassName?: string;
  /** Where focus goes on closing, when the control that opened it is gone. */
  finalFocus?: () => HTMLElement | true;
  footer?: ReactNode;
  onClose: () => void;
  open: boolean;
  title: string;
};

export function Modal({ bodyClassName, children, className, finalFocus, footer, onClose, open, title }: ModalProps) {
  // Base UI can't know the opener of a dialog that mounts already open, so note it here.
  const [opener, setOpener] = useState(() => (open ? document.activeElement : null));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(document.activeElement);
  }
  // An opener that went away with the old page leaves the new page's heading. A menu item
  // is different: it is always gone, and the default goes back to its menu's button.
  const returnToOpener = () => {
    if (!(opener instanceof HTMLElement) || opener === document.body) return true;
    if (opener.isConnected) return opener;
    return opener.getAttribute("role")?.startsWith("menuitem") ? true : document.querySelector<HTMLElement>("main h1") ?? true;
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="cms-backdrop-motion fixed inset-0 z-50 bg-cms-scrim/70" />
        <Dialog.Popup
          finalFocus={finalFocus ?? returnToOpener}
          className={cn(
            popupClass,
            "fixed left-1/2 top-1/2 z-50 flex max-h-modal-max-h w-140 max-w-viewport -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden bg-cms-bg",
            className
          )}
        >
          <Bar
            end={
              <BareIconButton aria-label="Close" onClick={onClose}>
                <XIcon aria-hidden="true" size={15} />
              </BareIconButton>
            }
            render={<header />}
            start={<Dialog.Title className="truncate text-ui-lg font-semibold">{title}</Dialog.Title>}
          />
          {/* A flex viewport shrinks with the bounded dialog. A percentage height
              resolves against intrinsic content here and can cover the footer. */}
          <ScrollArea className="flex min-h-0 flex-1 flex-col overflow-hidden" viewportClassName={cn("min-h-0 h-auto flex-1 p-3 text-ui", bodyClassName)}>
            {children}
          </ScrollArea>
          {footer ? <Bar edge="top" end={footer} render={<footer />} /> : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
