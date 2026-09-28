import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupPageSkeletonProps = {
  /** How many steps the stepper shows, so its segments line up with the real page. */
  stepCount: number;
};

type StepCountProps = {
  stepCount: number;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function HeaderSkeleton() {
  return (
    <div className="border-border flex flex-col gap-1 border-b pb-4">
      <Skeleton aria-hidden className="h-9 w-56 rounded-sm motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-4 w-40 rounded-sm motion-reduce:animate-none" />
    </div>
  );
}

function StepperSkeleton({ stepCount }: StepCountProps) {
  const segments = Array.from({ length: stepCount }, (_, index) => index);

  return (
    <div className="flex items-start gap-3">
      <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex h-9 items-center gap-1">
          {segments.map((index) => (
            <Skeleton
              key={index}
              aria-hidden
              className="h-1.5 flex-1 rounded-full motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="hidden gap-1 sm:flex">
          {segments.map((index) => (
            <div key={index} className="flex min-w-0 flex-1">
              <Skeleton aria-hidden className="h-4 w-16 rounded-sm motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <Skeleton aria-hidden className="h-3 w-32 rounded-sm motion-reduce:animate-none sm:hidden" />
      </div>
      <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
      <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
    </div>
  );
}

function StepBodySkeleton() {
  return (
    <div className="mx-auto mt-10 flex w-full max-w-2xl flex-1 flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Skeleton aria-hidden className="h-7 w-1/2 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-3/4 rounded-sm motion-reduce:animate-none" />
      </div>
      <Skeleton aria-hidden className="h-32 w-full rounded-xl motion-reduce:animate-none" />
    </div>
  );
}

function FooterSkeleton() {
  return (
    <div className="border-border sticky bottom-0 -mx-4 mt-10 -mb-6 flex items-center justify-between gap-3 border-t px-4 py-4 sm:-mx-6 sm:px-6">
      <Skeleton aria-hidden className="h-3 w-48 rounded-sm motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-9 w-28 rounded-full motion-reduce:animate-none" />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like an assessment setup page: header, stepper, step body and the footer pinned to the bottom. */
export function AssessmentSetupPageSkeleton({ stepCount }: AssessmentSetupPageSkeletonProps) {
  return (
    <div data-layout="fill" aria-busy="true" className="flex w-full flex-1 flex-col gap-6">
      <span className="sr-only">Loading</span>
      <HeaderSkeleton />
      <div className="flex flex-1 flex-col">
        <StepperSkeleton stepCount={stepCount} />
        <StepBodySkeleton />
        <FooterSkeleton />
      </div>
    </div>
  );
}
