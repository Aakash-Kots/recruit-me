import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so a candidate's own page, which sits beside it, never flashes a list skeleton.
/** Placeholder shaped like the filter bar and candidate rows, under the section's header, while the list loads. */
export default function TrackedCandidatesLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton aria-hidden className="h-8 w-full rounded-md motion-reduce:animate-none" />
      <SkeletonRows rowCount={5} hasAvatar hasTrailingLabel hasHeader />
    </div>
  );
}
