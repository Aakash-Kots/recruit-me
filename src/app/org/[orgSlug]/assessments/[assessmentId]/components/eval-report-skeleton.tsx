import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { cn } from "@/lib/helpers/common/cn";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportSkeletonProps = {
  eval: AssessmentEval;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DIMENSION_ROW_COUNTS: Record<AssessmentEval, number> = {
  [AssessmentEval.Code]: 4,
  [AssessmentEval.Steering]: 3,
};

const FINDING_CARD_WIDTHS = ["w-4/5", "w-3/5", "w-2/3"];

const INCIDENT_CARD_WIDTHS = ["w-1/2", "w-2/5", "w-3/5"];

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

function FindingCardsSkeleton() {
  return FINDING_CARD_WIDTHS.map((width) => (
    <div key={width} className="flex flex-col gap-3 rounded-xl border p-4">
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
  ));
}

function IncidentCardsSkeleton() {
  return INCIDENT_CARD_WIDTHS.map((width) => (
    <div key={width} className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-center gap-2">
        <Skeleton
          aria-hidden
          className={cn("h-4 rounded-sm motion-reduce:animate-none", width)}
        />
        <Skeleton
          aria-hidden
          className="h-3 w-24 rounded-sm motion-reduce:animate-none"
        />
      </div>
      <Skeleton
        aria-hidden
        className="h-3.5 w-4/5 rounded-sm motion-reduce:animate-none"
      />
      <div className="flex gap-1.5">
        <Skeleton
          aria-hidden
          className="h-6 w-32 rounded-full motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-6 w-28 rounded-full motion-reduce:animate-none"
        />
      </div>
      <Skeleton
        aria-hidden
        className="h-3.5 w-3/4 rounded-sm motion-reduce:animate-none"
      />
      <Skeleton
        aria-hidden
        className="h-7 w-24 rounded-full motion-reduce:animate-none"
      />
    </div>
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like a whole eval report: reading column and evidence pane. */
export function EvalReportSkeleton({ eval: evalKey }: EvalReportSkeletonProps) {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
      <EvalReportReadingSkeleton eval={evalKey} />
      <EvalEvidencePaneSkeleton />
    </div>
  );
}

/** Placeholder shaped like an eval report's reading column: verdict, dimension rows, then finding or incident cards. */
export function EvalReportReadingSkeleton({
  eval: evalKey,
}: EvalReportSkeletonProps) {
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
          {Array.from({ length: DIMENSION_ROW_COUNTS[evalKey] }, (_, index) => (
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
        {evalKey === AssessmentEval.Steering ? (
          <IncidentCardsSkeleton />
        ) : (
          <FindingCardsSkeleton />
        )}
      </div>
    </div>
  );
}
