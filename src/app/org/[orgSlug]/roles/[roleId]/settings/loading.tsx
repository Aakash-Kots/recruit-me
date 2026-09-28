import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the role settings header, details form and assessments list while they load. */
export default function RoleSettingsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>

      <div className="border-border flex flex-col gap-1 border-b pb-4">
        <Skeleton aria-hidden className="h-9 w-64 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-28 rounded-sm motion-reduce:animate-none" />
      </div>

      <div className="border-border flex flex-col gap-4 rounded-lg border p-4">
        <Skeleton aria-hidden className="h-4 w-20 rounded-sm motion-reduce:animate-none" />
        <div className="flex max-w-2xl flex-col gap-4">
          <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-24 w-full rounded-md motion-reduce:animate-none" />
        </div>
      </div>

      <SkeletonRows rowCount={3} hasAvatar={false} hasTrailingLabel hasHeader />
    </div>
  );
}
