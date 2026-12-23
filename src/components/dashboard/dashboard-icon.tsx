import {
  ArchiveIcon,
  BasketIcon,
  BellIcon,
  CaretUpDownIcon,
  DatabaseIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  FileIcon,
  FolderSimplePlusIcon,
  GearSixIcon,
  GlobeIcon,
  GridFourIcon,
  ImageIcon,
  LaptopIcon,
  ListBulletsIcon,
  LockIcon,
  MagnifyingGlassIcon,
  MailboxIcon,
  MonitorIcon,
  PlayIcon,
  UserIcon,
  UsersThreeIcon,
  WarningCircleIcon
} from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";

/** Dashboard glyph sizes follow the design. Site rail icons use Phosphor’s duotone weight. */
const icons = {
  archive: { Icon: ArchiveIcon, size: 14 },
  bell: { Icon: BellIcon, size: 14 },
  "bell-18": { Icon: BellIcon, size: 18 },
  "caret-up-down": { Icon: CaretUpDownIcon, size: 14 },
  "device-mobile": { Icon: DeviceMobileIcon, size: 14 },
  "device-tablet": { Icon: DeviceTabletIcon, size: 14 },
  "folder-simple-plus": { Icon: FolderSimplePlusIcon, size: 20 },
  globe: { Icon: GlobeIcon, size: 14 },
  "grid-four": { Icon: GridFourIcon, size: 14 },
  laptop: { Icon: LaptopIcon, size: 14 },
  "list-bullets": { Icon: ListBulletsIcon, size: 14 },
  lock: { Icon: LockIcon, size: 20 },
  "magnifying-glass": { Icon: MagnifyingGlassIcon, size: 20 },
  monitor: { Icon: MonitorIcon, size: 20 },
  "monitor-32": { Icon: MonitorIcon, size: 32 },
  play: { Icon: PlayIcon, size: 14 },
  "rail-basket": { Icon: BasketIcon, size: 16 },
  "rail-database": { Icon: DatabaseIcon, size: 16 },
  "rail-file": { Icon: FileIcon, size: 16 },
  "rail-gear-six": { Icon: GearSixIcon, size: 16 },
  "rail-image": { Icon: ImageIcon, size: 16 },
  "rail-mailbox": { Icon: MailboxIcon, size: 16 },
  "rail-user": { Icon: UserIcon, size: 16 },
  user: { Icon: UserIcon, size: 13 },
  "users-three": { Icon: UsersThreeIcon, size: 14 },
  "users-three-20": { Icon: UsersThreeIcon, size: 20 },
  "warning-circle": { Icon: WarningCircleIcon, size: 20 }
} as const;

export type DashboardIconName = keyof typeof icons;

export function DashboardIcon({ className, name }: { className?: string; name: DashboardIconName }) {
  const { Icon, size } = icons[name];
  return <Icon aria-hidden="true" className={cn("inline-block shrink-0", className)} size={size} weight={name.startsWith("rail-") ? "duotone" : "regular"} />;
}
