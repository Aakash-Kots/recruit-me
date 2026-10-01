import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the Candidates header, filter bar, and its Sent and Not sent groups. */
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

      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton
            aria-hidden
            className="h-4 w-20 rounded-sm motion-reduce:animate-none"
          />
          <SkeletonRows
            rowCount={3}
            hasAvatar
            hasTrailingLabel
            hasHeader={false}
          />
        </div>
      ))}
    </div>
  );
}
