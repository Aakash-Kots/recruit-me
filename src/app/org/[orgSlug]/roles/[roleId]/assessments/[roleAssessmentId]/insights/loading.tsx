import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox } from "@/shared-components/list-box";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the Insights header, tiles, charts and list while the cohort loads. */
export default function RoleAssessmentInsightsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>

      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="h-7 w-64 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-6 w-16 rounded-full motion-reduce:animate-none" />
      </div>

      <ListBox>
        <div className="grid grid-cols-2 gap-4 p-4 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton aria-hidden className="h-3 w-16 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-6 w-12 rounded-sm motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </ListBox>

      <ListBox>
        <div className="grid gap-6 p-4 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton
              key={index}
              aria-hidden
              className="h-36 w-full rounded-md motion-reduce:animate-none"
            />
          ))}
        </div>
      </ListBox>

      <SkeletonRows rowCount={4} hasAvatar={false} hasTrailingLabel={false} hasHeader />
    </div>
  );
}
