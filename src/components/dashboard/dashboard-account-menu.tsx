import { Menu } from "@base-ui/react/menu";
import { cn } from "../../lib/class-names";
import { LogOut } from "lucide-react";
import { Avatar, focusRing, MenuItem, MenuPopup, MenuSeparator } from "../atoms";

type DashboardAccountMenuProps = {
  email?: string;
  name: string;
  onSignOut: () => Promise<void>;
};

/** The signed-in person's avatar, opening their name, email and Sign out. */
export function DashboardAccountMenu({ email, name, onSignOut }: DashboardAccountMenuProps) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`Account: ${name}`} className={cn("rounded-full", focusRing)}>
        <Avatar name={name} />
      </Menu.Trigger>
      {/* Hangs 4px below the 40px header rather than the 28px avatar. */}
      <MenuPopup className="w-52" sideOffset={10}>
        <div className="px-2 pb-1.5 pt-1">
          <p className="m-0 truncate font-semibold text-cms-text">{name}</p>
          {email ? <p className="m-0 truncate text-cms-subtle">{email}</p> : null}
        </div>
        <MenuSeparator />
        <MenuItem icon={<LogOut size={13} />} onClick={() => void onSignOut()}>
          Sign out
        </MenuItem>
      </MenuPopup>
    </Menu.Root>
  );
}
