import { CANDIDATE_ASSESSMENTS_PAGE_META } from "@/lib/constants/assessments";
import { Card } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";
import { AssessmentCardGrid } from "@/shared-components/assessment-card";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SKELETON_CARD_COUNT = 3;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The header is static, so it paints for real and only the tabs and cards wait.
/** Placeholder shaped like the Assessments header, its Open/Closed tabs, and a grid of cards while the list loads. */
export default function CandidateAssessmentsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader title="Assessments" meta={CANDIDATE_ASSESSMENTS_PAGE_META} />
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3.5">
          <Skeleton aria-hidden className="h-5 w-20 rounded-sm motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-20 rounded-sm motion-reduce:animate-none" />
        </div>
        <AssessmentCardGrid>
          {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
            <Card key={index} className="gap-2.5 p-4">
              <div className="flex items-start justify-between gap-3">
                <Skeleton aria-hidden className="h-4 w-3/5 rounded-sm motion-reduce:animate-none" />
                <Skeleton aria-hidden className="h-5 w-20 rounded-full motion-reduce:animate-none" />
              </div>
              <Skeleton aria-hidden className="h-3.5 w-1/3 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-3 w-1/2 rounded-sm motion-reduce:animate-none" />
            </Card>
          ))}
        </AssessmentCardGrid>
      </div>
    </div>
  );
}
