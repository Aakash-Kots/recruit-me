import { AssessmentDetailBodySkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body-skeleton";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The assessment detail page's header and body as placeholders. */
export default function AssessmentDetailLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <div className="flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="size-13 rounded-full motion-reduce:animate-none" />
        <div className="flex flex-col gap-2">
          <Skeleton aria-hidden className="h-7 w-56 motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-80 motion-reduce:animate-none" />
        </div>
      </div>
      <AssessmentDetailBodySkeleton />
    </div>
  );
}
