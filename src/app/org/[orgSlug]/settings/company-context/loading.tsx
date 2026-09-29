import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DOCUMENT_ROW_COUNT = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DocumentRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton aria-hidden className="size-9 shrink-0 rounded-md motion-reduce:animate-none" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Skeleton aria-hidden className="h-4 w-48 max-w-full rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-3 w-32 max-w-full rounded-sm motion-reduce:animate-none" />
      </div>
      <Skeleton aria-hidden className="hidden h-3 w-20 rounded-sm motion-reduce:animate-none sm:block" />
      <Skeleton aria-hidden className="h-8 w-40 rounded-md motion-reduce:animate-none" />
      <Skeleton aria-hidden className="size-8 rounded-full motion-reduce:animate-none" />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the company documents card: its header, actions and document rows. */
export default function CompanyContextSettingsLoading() {
  return (
    <div aria-busy="true" className="border-border flex flex-col rounded-lg border">
      <span className="sr-only">Loading</span>

      <div className="border-border flex items-start justify-between gap-4 border-b px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Skeleton aria-hidden className="h-4 w-32 rounded-sm motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-3 w-2/3 rounded-sm motion-reduce:animate-none" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Skeleton aria-hidden className="h-8 w-36 rounded-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
        </div>
      </div>

      <div className="divide-border flex flex-col divide-y">
        {Array.from({ length: DOCUMENT_ROW_COUNT }, (_, index) => (
          <DocumentRowSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}
