import { cn } from "../../lib/class-names";

/** Inline Three Acts brand mark; currentColor keeps it legible in either theme. */
export function Logo({ alt = "Three Acts Source", className }: { alt?: string; className?: string }) {
  const decorative = alt === "";

  return (
    <svg
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : alt}
      className={cn("size-6 shrink-0 text-cms-text", className)}
      focusable="false"
      role={decorative ? undefined : "img"}
      viewBox="0 0 86 86"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M30.9015 51.727L21.8336 67.0794L33.0925 73.5603L41.891 57.92C42.3039 57.1859 43.3622 57.1817 43.781 57.9124L52.9652 73.9368L64.2241 67.4559L55.4844 51.7666C55.1652 51.1936 54.5595 50.8382 53.9021 50.8382H32.4611C31.82 50.8382 31.2268 51.1763 30.9015 51.727Z" fill="currentColor"/>
      <path d="M56.5743 48.6997L74.4435 48.8531L74.8739 35.8913L56.4588 36.1144C55.6147 36.1249 55.0819 35.2132 55.5072 34.4862L64.8341 18.544L53.5753 12.0631L44.3172 27.4539C43.979 28.0161 43.9732 28.7168 44.3019 29.2844L55.0224 47.7975C55.3429 48.351 55.9332 48.6942 56.5743 48.6997Z" fill="currentColor"/>
      <path d="M41.9273 27.9064L33.1259 12.4006L21.8671 18.8815L31.0533 34.2987C31.4844 35.0223 30.9589 35.9382 30.1148 35.9344L11.6037 35.8523L11.6037 48.8141L29.6015 49.1126C30.2588 49.1235 30.8703 48.7782 31.199 48.2105L41.9195 29.6974C42.2401 29.1439 42.243 28.4626 41.9273 27.9064Z" fill="currentColor"/>
    </svg>
  );
}
