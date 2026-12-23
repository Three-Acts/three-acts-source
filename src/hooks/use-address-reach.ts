import { useEffect, useState } from "react";
import type { MembersView } from "@three-acts/authoring/agency";
import type { SiteAdministration } from "../cms/backend-context";
import { addressReach } from "../components/site-content/form-draft";

/** Who among a form's addresses gets the answers. Without the member list no one is told apart. */
export function useAddressReach({ members: load, slug }: Pick<SiteAdministration, "members" | "slug">) {
  const [members, setMembers] = useState<MembersView>();
  useEffect(() => {
    let current = true;
    load().then((next) => { if (current) setMembers(next); }, () => {});
    return () => { current = false; };
  }, [load]);
  return (address: string) => addressReach(address, members, slug);
}
