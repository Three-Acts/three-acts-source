import { useMemo } from "react";
import type { InvitationSent } from "@three-acts/authoring/agency";
import { copyText } from "../../lib/copy-text";
import { useToast } from "../atoms";

/**
 * The toasts after sending or resending an invitation. With email set up they
 * confirm it went; without, they hold the link to copy and send by hand.
 */
export function useInvitationToasts() {
  const toast = useToast();
  return useMemo(() => {
    async function copyLink(link: string) {
      if (await copyText(link)) toast.push({ tone: "success", title: "Invitation link copied", duration: 4000 });
      else toast.push({ tone: "error", emphasis: "tinted", title: "The link couldn’t be copied", description: `Select and copy it: ${link}` });
    }

    function linkReady(link: string, title: string, description: string) {
      toast.push({ tone: "success", title, description, actions: [{ label: "Copy link", onClick: () => void copyLink(link) }] });
    }

    /** A new invitation: emailed, or ready to copy. */
    function sent(email: string, result: InvitationSent, emailed: { title: string; description?: string }) {
      if (result.delivery === "link" && result.link) {
        linkReady(result.link, `Invitation ready for ${email}`, "Email isn’t set up yet, so copy the link and send it to them yourself.");
      } else {
        toast.push({ tone: "success", ...emailed, duration: 6000 });
      }
    }

    /** A resent invitation: the old link stops working either way. */
    function resent(email: string, result: InvitationSent) {
      if (result.delivery === "link" && result.link) {
        linkReady(result.link, "Invitation link refreshed", `The old link stops working. Copy the new one and send it to ${email}.`);
      } else {
        toast.push({ tone: "success", title: `Invitation resent to ${email}`, duration: 5000 });
      }
    }

    return { copyLink, sent, resent };
  }, [toast]);
}
