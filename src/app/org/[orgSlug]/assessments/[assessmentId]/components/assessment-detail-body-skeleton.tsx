import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The answer board's heading and cards as placeholders while their reads resolve. */
export function AssessmentDetailBodySkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <Skeleton className="h-4 w-24 motion-reduce:animate-none" />
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1, 2].map((card) => (
          <div
            key={card}
            className="flex flex-col gap-4 rounded-xl border p-4 last:lg:col-span-2"
          >
            <Skeleton className="h-4 w-1/3 motion-reduce:animate-none" />
            <Skeleton className="h-5 w-4/5 motion-reduce:animate-none" />
            <Skeleton className="h-10 w-full rounded-md motion-reduce:animate-none" />
            <Skeleton className="ml-auto h-4 w-16 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
