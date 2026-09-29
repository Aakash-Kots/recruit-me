import { Card } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SkeletonCardProps = {
  rowCount: number;
  /** Whether each row ends in a button, as only "Your move" rows do. */
  hasRowAction: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SkeletonCard({ rowCount, hasRowAction }: SkeletonCardProps) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-border flex items-center gap-3 border-b px-5 py-4">
        <Skeleton aria-hidden className="size-8 rounded-lg motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-36 rounded-sm motion-reduce:animate-none" />
      </div>
      <div className="divide-border flex flex-col divide-y">
        {Array.from({ length: rowCount }, (_, index) => (
          <div key={index} className="flex items-center gap-4 px-5 py-4">
            <Skeleton aria-hidden className="size-8 shrink-0 rounded-full motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton aria-hidden className="h-3 w-40 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-2.5 w-64 max-w-full rounded-sm motion-reduce:animate-none" />
            </div>
            {hasRowAction ? (
              <Skeleton aria-hidden className="h-8 w-20 rounded-full motion-reduce:animate-none" />
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so it covers the overview alone, not every page under the workspace.
/** Placeholder shaped like the overview's header, summary line and three cards while it loads. */
export default function OrgOverviewLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="size-12 rounded-lg motion-reduce:animate-none" />
        <div className="flex flex-col gap-2">
          <Skeleton aria-hidden className="h-7 w-48 motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-80 max-w-full motion-reduce:animate-none" />
        </div>
      </div>
      <SkeletonCard rowCount={2} hasRowAction />
      <div className="grid gap-6 lg:grid-cols-2">
        <SkeletonCard rowCount={2} hasRowAction={false} />
        <SkeletonCard rowCount={2} hasRowAction={false} />
      </div>
    </div>
  );
}
