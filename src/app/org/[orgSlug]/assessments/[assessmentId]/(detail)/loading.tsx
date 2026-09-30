import { AssessmentDetailBodySkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body-skeleton";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EVAL_TILE_COUNT = 4;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AssessmentDetailHeaderSkeleton() {
  return (
    <div className="flex items-center gap-3 border-b pb-4">
      <Skeleton
        aria-hidden
        className="size-13 rounded-full motion-reduce:animate-none"
      />
      <div className="flex flex-col gap-2">
        <Skeleton aria-hidden className="h-7 w-56 motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-80 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function EvalTileGridSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton
        aria-hidden
        className="h-4 w-16 rounded-sm motion-reduce:animate-none"
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: EVAL_TILE_COUNT }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-3 rounded-xl border p-4"
          >
            <Skeleton
              aria-hidden
              className="h-4 w-28 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-2 w-28 rounded-full motion-reduce:animate-none"
            />
            <div className="flex h-40 items-center justify-center">
              <Skeleton
                aria-hidden
                className="size-24 rounded-full motion-reduce:animate-none"
              />
            </div>
            <Skeleton
              aria-hidden
              className="h-3.5 w-full rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-3.5 w-2/3 rounded-sm motion-reduce:animate-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The assessment detail page as placeholders: header, eval tiles, then the answer board. */
export default function AssessmentDetailLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <AssessmentDetailHeaderSkeleton />
      <EvalTileGridSkeleton />
      <AssessmentDetailBodySkeleton />
    </div>
  );
}
