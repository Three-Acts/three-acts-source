import type { CSSProperties } from "react";
import { cn } from "../../lib/class-names";
import bell from "../../assets/icons/bell.svg";
import bell18 from "../../assets/icons/bell-18.svg";
import caretUpDown from "../../assets/icons/caret-up-down.svg";
import deviceMobile from "../../assets/icons/device-mobile.svg";
import deviceTablet from "../../assets/icons/device-tablet.svg";
import folderSimplePlus from "../../assets/icons/folder-simple-plus.svg";
import globe from "../../assets/icons/globe.svg";
import gridFour from "../../assets/icons/grid-four.svg";
import laptop from "../../assets/icons/laptop.svg";
import listBullets from "../../assets/icons/list-bullets.svg";
import lock from "../../assets/icons/lock.svg";
import magnifyingGlass from "../../assets/icons/magnifying-glass.svg";
import monitor from "../../assets/icons/monitor.svg";
import monitor32 from "../../assets/icons/monitor-32.svg";
import play from "../../assets/icons/play.svg";
import railBasket from "../../assets/icons/rail-basket.svg";
import railDatabase from "../../assets/icons/rail-database.svg";
import railFile from "../../assets/icons/rail-file.svg";
import railGearSix from "../../assets/icons/rail-gear-six.svg";
import railImage from "../../assets/icons/rail-image.svg";
import railMailbox from "../../assets/icons/rail-mailbox.svg";
import railUser from "../../assets/icons/rail-user.svg";
import user from "../../assets/icons/user.svg";
import usersThree from "../../assets/icons/users-three.svg";
import usersThree20 from "../../assets/icons/users-three-20.svg";
import warningCircle from "../../assets/icons/warning-circle.svg";

/**
 * The Phosphor glyphs the dashboard and site designs use, exported from Figma
 * at the size each one is drawn. Each file is the glyph's shape only: it's
 * painted through a mask in `currentColor`, so it follows the text colour. The
 * duotone rail glyphs keep their 20% back layer in the mask's alpha.
 */
const icons = {
  bell: { src: bell, size: 14 },
  "bell-18": { src: bell18, size: 18 },
  "caret-up-down": { src: caretUpDown, size: 14 },
  "device-mobile": { src: deviceMobile, size: 14 },
  "device-tablet": { src: deviceTablet, size: 14 },
  "folder-simple-plus": { src: folderSimplePlus, size: 20 },
  globe: { src: globe, size: 14 },
  "grid-four": { src: gridFour, size: 14 },
  laptop: { src: laptop, size: 14 },
  "list-bullets": { src: listBullets, size: 14 },
  lock: { src: lock, size: 20 },
  "magnifying-glass": { src: magnifyingGlass, size: 20 },
  monitor: { src: monitor, size: 20 },
  "monitor-32": { src: monitor32, size: 32 },
  play: { src: play, size: 14 },
  "rail-basket": { src: railBasket, size: 16 },
  "rail-database": { src: railDatabase, size: 16 },
  "rail-file": { src: railFile, size: 16 },
  "rail-gear-six": { src: railGearSix, size: 16 },
  "rail-image": { src: railImage, size: 16 },
  "rail-mailbox": { src: railMailbox, size: 16 },
  "rail-user": { src: railUser, size: 16 },
  user: { src: user, size: 13 },
  "users-three": { src: usersThree, size: 14 },
  "users-three-20": { src: usersThree20, size: 20 },
  "warning-circle": { src: warningCircle, size: 20 }
} as const;

export type DashboardIconName = keyof typeof icons;

export function DashboardIcon({ className, name }: { className?: string; name: DashboardIconName }) {
  const { size, src } = icons[name];
  const style: CSSProperties = { width: size, height: size, maskImage: `url("${src}")`, WebkitMaskImage: `url("${src}")` };
  return <span aria-hidden="true" className={cn("inline-block shrink-0 bg-current [mask-repeat:no-repeat] [mask-size:100%_100%]", className)} style={style} />;
}
