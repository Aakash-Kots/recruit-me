import { Skeleton } from "@/shadcn-components/skeleton";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the pipeline header, filter bar and lead rows while the board loads. */
export default function PipelineLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="border-border flex flex-col gap-2 border-b pb-4">
        <Skeleton aria-hidden className="h-7 w-64 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-3 w-96 max-w-full rounded-sm motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton aria-hidden className="h-8 w-full rounded-md motion-reduce:animate-none" />
        <SkeletonRows rowCount={5} hasAvatar hasTrailingLabel hasHeader />
      </div>
    </div>
  );
}
