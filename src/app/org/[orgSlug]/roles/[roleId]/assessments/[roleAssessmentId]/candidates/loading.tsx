import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LIST_ROW_COUNT = 8;

const EVAL_ROW_COUNT = 2;

const STAT_COUNT = 4;

const CRITERION_COUNT = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RankedListSkeleton() {
  return (
    <div className="flex flex-col gap-0.5">
      {Array.from({ length: LIST_ROW_COUNT }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-3 py-2">
          <Skeleton
            aria-hidden
            className="h-3 w-4 rounded-sm motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="size-7 rounded-full motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-4 flex-1 rounded-sm motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-4 w-7 rounded-sm motion-reduce:animate-none"
          />
        </div>
      ))}
    </div>
  );
}

function CandidateDetailSkeleton() {
  return (
    <div className="border-border flex flex-col gap-6 rounded-xl border p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton
            aria-hidden
            className="size-12 rounded-full motion-reduce:animate-none"
          />
          <div className="flex flex-col gap-2">
            <Skeleton
              aria-hidden
              className="h-5 w-40 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-4 w-56 rounded-sm motion-reduce:animate-none"
            />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Skeleton
            aria-hidden
            className="h-9 w-14 rounded-sm motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-3 w-28 rounded-sm motion-reduce:animate-none"
          />
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {Array.from({ length: EVAL_ROW_COUNT }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton
              aria-hidden
              className="h-4 w-24 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-2 w-full rounded-full motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-3 w-40 rounded-sm motion-reduce:animate-none"
            />
          </div>
        ))}
      </div>

      <div className="border-border grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-4">
        {Array.from({ length: STAT_COUNT }, (_, index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <Skeleton
              aria-hidden
              className="h-3 w-14 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-4 w-20 rounded-sm motion-reduce:animate-none"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Skeleton
          aria-hidden
          className="h-4 w-36 rounded-sm motion-reduce:animate-none"
        />
        {Array.from({ length: CRITERION_COUNT }, (_, index) => (
          <Skeleton
            key={index}
            aria-hidden
            className="h-4 w-3/4 rounded-sm motion-reduce:animate-none"
          />
        ))}
      </div>

      <div className="flex items-center gap-3">
        <Skeleton
          aria-hidden
          className="h-5 w-16 rounded-full motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-8 w-24 rounded-full motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="ml-auto h-4 w-20 rounded-sm motion-reduce:animate-none"
        />
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the Candidates header, the tabs and filter, and the ranked list beside the selected candidate's panel. */
export default function RoleAssessmentCandidatesLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>

      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton
          aria-hidden
          className="h-7 w-64 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-6 w-16 rounded-full motion-reduce:animate-none"
        />
      </div>

      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <Skeleton
            aria-hidden
            className="h-9 w-80 rounded-full motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-8 w-full rounded-md motion-reduce:animate-none md:max-w-sm"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <Skeleton
            aria-hidden
            className="h-4 w-80 rounded-sm motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-8 w-36 rounded-full motion-reduce:animate-none"
          />
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <RankedListSkeleton />
          <CandidateDetailSkeleton />
        </div>
      </div>
    </div>
  );
}
