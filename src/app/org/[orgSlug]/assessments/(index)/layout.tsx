import type { ReactNode } from "react";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsIndexLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A route group, so the header frames the list but not an assessment's own
// page, which sits beside it.
/** The Assessments header above the list of issued assessments. */
export default function AssessmentsIndexLayout({
  children,
}: AssessmentsIndexLayoutProps) {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Assessments" />
      {children}
    </div>
  );
}
