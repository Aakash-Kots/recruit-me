import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the header, KPI strip, focused assessment card and rail while the person loads. */
export default function CandidatePersonLoading() {
  return (
    <div aria-hidden className="flex w-full flex-col gap-6">
      <div className="flex items-center gap-3 border-b pb-4">
        <Skeleton className="size-13 rounded-full motion-reduce:animate-none" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-56 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-80 motion-reduce:animate-none" />
        </div>
      </div>
      <Skeleton className="h-20 w-full rounded-xl motion-reduce:animate-none" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-56 w-full rounded-md motion-reduce:animate-none" />
        <div className="flex flex-col gap-6">
          <Skeleton className="h-40 w-full rounded-md motion-reduce:animate-none" />
          <Skeleton className="h-28 w-full rounded-md motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
