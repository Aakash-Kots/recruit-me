import { cn } from "@/lib/helpers/common/cn";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DIMENSION_ROW_COUNT = 4;

const FINDING_CARD_WIDTHS = ["w-4/5", "w-3/5", "w-2/3"];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalEvidencePaneSkeleton() {
  return (
    <div className="hidden flex-col gap-4 self-start rounded-xl border p-4 lg:flex">
      <Skeleton
        aria-hidden
        className="h-4 w-20 rounded-sm motion-reduce:animate-none"
      />
      <Skeleton
        aria-hidden
        className="h-3.5 w-3/4 rounded-sm motion-reduce:animate-none"
      />
      <Skeleton
        aria-hidden
        className="h-48 w-full rounded-md motion-reduce:animate-none"
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like a whole eval report: reading column and evidence pane. */
export function EvalReportSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
      <EvalReportReadingSkeleton />
      <EvalEvidencePaneSkeleton />
    </div>
  );
}

/** Placeholder shaped like an eval report's reading column: verdict, dimension rows and finding cards. */
export function EvalReportReadingSkeleton() {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <Skeleton
          aria-hidden
          className="h-4 w-64 rounded-sm motion-reduce:animate-none"
        />
        <div className="flex items-center gap-3">
          <Skeleton
            aria-hidden
            className="h-2 w-28 rounded-full motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-4 w-32 rounded-sm motion-reduce:animate-none"
          />
        </div>
        <Skeleton
          aria-hidden
          className="h-6 w-full rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-6 w-3/4 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-4 w-2/3 rounded-sm motion-reduce:animate-none"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton
          aria-hidden
          className="h-5 w-28 rounded-sm motion-reduce:animate-none"
        />
        <div className="rounded-xl border px-4">
          {Array.from({ length: DIMENSION_ROW_COUNT }, (_, index) => (
            <div
              key={index}
              className="flex flex-col gap-2 border-b py-4 last:border-b-0"
            >
              <div className="flex items-center gap-3">
                <Skeleton
                  aria-hidden
                  className="h-4 w-36 rounded-sm motion-reduce:animate-none"
                />
                <Skeleton
                  aria-hidden
                  className="ml-auto h-1.5 w-16 rounded-full motion-reduce:animate-none"
                />
                <Skeleton
                  aria-hidden
                  className="h-3 w-20 rounded-sm motion-reduce:animate-none"
                />
              </div>
              <Skeleton
                aria-hidden
                className="h-3.5 w-3/4 rounded-sm motion-reduce:animate-none"
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton
          aria-hidden
          className="h-5 w-28 rounded-sm motion-reduce:animate-none"
        />
        {FINDING_CARD_WIDTHS.map((width) => (
          <div
            key={width}
            className="flex flex-col gap-3 rounded-xl border p-4"
          >
            <Skeleton
              aria-hidden
              className={cn("h-4 rounded-sm motion-reduce:animate-none", width)}
            />
            <div className="flex gap-1.5">
              <Skeleton
                aria-hidden
                className="h-6 w-28 rounded-full motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-6 w-24 rounded-full motion-reduce:animate-none"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
