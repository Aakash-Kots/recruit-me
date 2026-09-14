import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExampleCardSectionProps = {
  label: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One row of an example card: a mono label on the left, its content on the right, ruled from above. */
export function ExampleCardSection({
  label,
  children,
}: ExampleCardSectionProps) {
  return (
    <div className="border-border grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3 border-t px-4 py-3">
      <span className="text-muted-foreground font-mono text-[11px] leading-5 tracking-wide uppercase">
        {label}
      </span>
      {children}
    </div>
  );
}
