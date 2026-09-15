// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BrandMarkProps = {
  hasWordmark: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The recruit-me logomark, with an optional wordmark alongside it. */
export function BrandMark({ hasWordmark }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden
        className="inline-flex size-7.5 items-center justify-center rounded-md bg-foreground font-mono text-xs font-semibold tracking-tighter text-background"
      >
        r/
      </span>
      {hasWordmark ? (
        <span className="font-mono text-sm font-semibold tracking-tight text-foreground">
          recruit-me
        </span>
      ) : (
        <span className="sr-only">recruit-me</span>
      )}
    </span>
  );
}
