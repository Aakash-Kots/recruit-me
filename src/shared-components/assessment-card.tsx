import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentCardProps = {
  href: string;
  title: string;
  /** Where the assessment stands, set opposite the title. */
  status: ReactNode;
  /** The detail lines under the title. */
  children: ReactNode;
};

type AssessmentCardGridProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One assessment as a card linking to it: a title with its status, then the lines each list chooses. */
export function AssessmentCard({
  href,
  title,
  status,
  children,
}: AssessmentCardProps) {
  return (
    <Link
      href={href}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px]"
    >
      <Card className="hover:border-primary/40 h-full gap-1.5 p-4 transition-colors">
        <div className="flex items-start justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-semibold">{title}</span>
          {status}
        </div>
        {children}
      </Card>
    </Link>
  );
}

/** The wrapping grid a list of assessment cards sits in. */
export function AssessmentCardGrid({ children }: AssessmentCardGridProps) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}
