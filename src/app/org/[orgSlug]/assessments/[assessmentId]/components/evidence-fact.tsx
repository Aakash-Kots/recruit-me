import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvidenceFactProps = {
  heading: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One labelled fact in the evidence pane. */
export function EvidenceFact({ heading, children }: EvidenceFactProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{heading}</p>
      <div className="text-sm text-pretty">{children}</div>
    </div>
  );
}
