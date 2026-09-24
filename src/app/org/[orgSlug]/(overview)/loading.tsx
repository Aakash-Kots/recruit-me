import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so it covers the overview alone, not every page under the workspace.
/** Placeholder shaped like the overview's header, stat strip, boxes and members aside while it loads. */
export default function OrgOverviewLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="size-12 rounded-lg motion-reduce:animate-none" />
        <div className="flex flex-col gap-2">
          <Skeleton aria-hidden className="h-7 w-48 motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-32 motion-reduce:animate-none" />
        </div>
      </div>
      <Skeleton aria-hidden className="h-20 w-full rounded-lg motion-reduce:animate-none" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-6">
          <SkeletonRows rowCount={4} hasAvatar={false} hasTrailingLabel hasHeader />
          <SkeletonRows rowCount={3} hasAvatar={false} hasTrailingLabel={false} hasHeader />
        </div>
        <SkeletonRows rowCount={4} hasAvatar hasTrailingLabel={false} hasHeader />
      </div>
    </div>
  );
}
