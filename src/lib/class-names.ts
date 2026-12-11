import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge classifies unknown `text-*` values as colors, so a custom font
 * size (`text-field`) and a custom color (`text-cms-text`) look like the same
 * conflict group and one gets dropped. Registering the project's `--text-*`
 * scale keeps size and color independent. The other entries let named layout
 * tokens (`w-pane`, `max-w-viewport`, `tracking-label`, ...) dedupe against
 * their numeric siblings instead of both surviving in the class string.
 *
 * Keep these groups in sync with the utility classes used by Source.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["micro", "ui", "ui-lg", "title", "field", "display", "h2", "h3", "lede", "body", "small"],
      spacing: ["bar", "control", "control-sm", "pane", "select-col", "col-min", "modal-max-h", "hero"],
      container: ["viewport", "viewport-tight"],
      tracking: ["label", "eyebrow"],
      leading: ["display"]
    }
  }
});

export function cn(...classes: Array<string | false | null | undefined>) {
  return merge(classes.filter(Boolean).join(" "));
}

type VariantDefinitions = Record<string, Record<string, string[]>>;

type VariantSelection<Variants extends VariantDefinitions> = {
  [Key in keyof Variants]?: Extract<keyof Variants[Key], string>;
} & { className?: string };

type VariantConfig<Variants extends VariantDefinitions> = {
  base?: string | string[];
  variants?: Variants;
  defaultVariants?: { [Key in keyof Variants]?: keyof Variants[Key] };
};

/** Applies the base classes, selected variants, and caller overrides in order. */
export function cv<Variants extends VariantDefinitions>(config: VariantConfig<Variants>) {
  return (selection: VariantSelection<Variants> = {}): string => {
    const { className, ...selected } = selection;
    const classes = Array.isArray(config.base) ? [...config.base] : [config.base];
    const variants = config.variants ?? ({} as Variants);

    for (const key of Object.keys(variants) as Array<keyof Variants & string>) {
      const value = (selected as VariantSelection<Variants>)[key] ?? config.defaultVariants?.[key];
      if (value) classes.push(...(variants[key][value as string] ?? []));
    }

    classes.push(className);
    return classes.filter(Boolean).join(" ");
  };
}
