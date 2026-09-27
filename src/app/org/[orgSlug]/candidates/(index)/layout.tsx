import type { ReactNode } from "react";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatesIndexLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A route group, so the header and the list's loading skeleton frame the list
// but not a candidate's own page, which sits beside it.
/** The Candidates header above the candidate list. */
export default function CandidatesIndexLayout({
  children,
}: CandidatesIndexLayoutProps) {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Candidates" />
      {children}
    </div>
  );
}
