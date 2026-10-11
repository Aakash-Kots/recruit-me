import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the Candidates header, filter bar, ranked tier lanes, and the In progress group. */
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

      <Skeleton
        aria-hidden
        className="h-8 w-full rounded-md motion-reduce:animate-none"
      />

      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton
            aria-hidden
            className="h-5 w-56 rounded-sm motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-4 w-44 rounded-sm motion-reduce:animate-none"
          />
        </div>
        <Skeleton
          aria-hidden
          className="h-8 w-36 rounded-full motion-reduce:animate-none"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Skeleton
          aria-hidden
          className="h-4 w-16 rounded-sm motion-reduce:animate-none"
        />
        <div className="grid gap-2 lg:grid-cols-2">
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton
              key={index}
              aria-hidden
              className="h-36 w-full rounded-xl motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>

      <Skeleton
        aria-hidden
        className="h-5 w-72 rounded-sm motion-reduce:animate-none"
      />

      <div className="flex flex-col gap-2">
        <Skeleton
          aria-hidden
          className="h-4 w-20 rounded-sm motion-reduce:animate-none"
        />
        <SkeletonRows
          rowCount={2}
          hasAvatar
          hasTrailingLabel
          hasHeader={false}
        />
      </div>
    </div>
  );
}
