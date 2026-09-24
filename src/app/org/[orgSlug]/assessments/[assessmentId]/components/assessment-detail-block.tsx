import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailBlockProps = {
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One titled block inside an answer card's side sheet. */
export function AssessmentDetailBlock({
  title,
  children,
}: AssessmentDetailBlockProps) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
      {children}
    </section>
  );
}
