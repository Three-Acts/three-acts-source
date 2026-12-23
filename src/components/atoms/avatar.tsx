import { cn, cv } from "../../lib/class-names";
import { initials } from "../../lib/format";

const avatarVariants = cv({
  base: ["relative grid shrink-0 place-items-center overflow-hidden border border-cms-line-strong bg-cms-raised text-cms-text select-none"],
  variants: {
    shape: {
      // A person: the signed-in user or a member.
      person: ["rounded-full"],
      // A client workspace's mark.
      workspace: ["rounded-cms"]
    },
    size: {
      sm: ["size-7 text-micro font-medium tracking-label"],
      md: ["size-9 text-micro font-medium tracking-label"],
      lg: ["size-10 text-ui-lg font-semibold"]
    }
  },
  defaultVariants: { shape: "person", size: "sm" }
});

type AvatarProps = {
  className?: string;
  /** Whose avatar it is; also the accessible name unless `decorative`. */
  name: string;
  /** A logo or photo. Initials show until one exists. */
  src?: string;
  /** Initials when the name can't give them, e.g. an email address. */
  initials?: string;
  shape?: "person" | "workspace";
  /** 28px (sm), 36px (md), 40px (lg). */
  size?: "sm" | "md" | "lg";
  /** Next to the name it stands for, the avatar adds nothing for a screen reader. */
  decorative?: boolean;
};

export function Avatar({ className, decorative = true, initials: shown, name, shape, size, src }: AvatarProps) {
  return (
    <span aria-hidden={decorative || undefined} aria-label={decorative ? undefined : name} className={cn(avatarVariants({ shape, size }), className)} role={decorative ? undefined : "img"}>
      {/* Initials are a picture, not words: drawn by CSS, they stay out of the text of a button's label. */}
      {src ? <img alt="" className="size-full object-cover" src={src} /> : <span aria-hidden="true" className="before:content-[attr(data-initials)]" data-initials={shown ?? initials(name)} />}
    </span>
  );
}
