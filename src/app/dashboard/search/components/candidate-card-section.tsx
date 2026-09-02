import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardSectionProps = {
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shared by the card face and its expansion so the two cannot drift into
// looking like different kinds of thing when one sits directly below the other.
/** One labelled band of a candidate card. */
export function CandidateCardSection({
  title,
  children,
}: CandidateCardSectionProps) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}
