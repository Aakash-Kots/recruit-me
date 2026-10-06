import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupPageSkeletonProps = {
  /** How many pages the stepper shows, so its dots line up with the real page. */
  chapterCount: number;
  /** Whether the page has a title header above the stepper; the new-assessment page does not. */
  hasHeader: boolean;
};

type ChapterCountProps = {
  chapterCount: number;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function HeaderSkeleton() {
  return (
    <div className="border-border flex flex-col gap-1 border-b pb-4">
      <Skeleton
        aria-hidden
        className="h-9 w-56 rounded-sm motion-reduce:animate-none"
      />
      <Skeleton
        aria-hidden
        className="h-4 w-40 rounded-sm motion-reduce:animate-none"
      />
    </div>
  );
}

function DotStepperSkeleton({ chapterCount }: ChapterCountProps) {
  const dots = Array.from({ length: chapterCount }, (_, index) => index);

  return (
    <div className="flex items-center justify-center">
      {dots.map((index) => (
        <div key={index} className="flex items-center">
          {index === 0 ? null : (
            <span aria-hidden className="bg-border h-px w-8 sm:w-14" />
          )}
          <span className="flex size-6 items-center justify-center">
            <Skeleton
              aria-hidden
              className="size-2.5 rounded-full motion-reduce:animate-none"
            />
          </span>
        </div>
      ))}
    </div>
  );
}

function SectionSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Skeleton
          aria-hidden
          className="h-5 w-48 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-4 w-2/3 rounded-sm motion-reduce:animate-none"
        />
      </div>
      <Skeleton
        aria-hidden
        className="h-24 w-full rounded-xl motion-reduce:animate-none"
      />
    </div>
  );
}

function ChapterBodySkeleton() {
  return (
    <div className="mx-auto mt-8 flex w-full max-w-2xl flex-1 flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <Skeleton
          aria-hidden
          className="h-7 w-1/2 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-4 w-3/4 rounded-sm motion-reduce:animate-none"
        />
      </div>
      <SectionSkeleton />
      <SectionSkeleton />
    </div>
  );
}

function FooterSkeleton() {
  return (
    <div className="border-border sticky bottom-0 -mx-4 mt-10 -mb-6 flex items-center justify-between gap-3 border-t px-4 py-4 sm:-mx-6 sm:px-6">
      <Skeleton
        aria-hidden
        className="h-9 w-20 rounded-full motion-reduce:animate-none"
      />
      <Skeleton
        aria-hidden
        className="h-9 w-28 rounded-full motion-reduce:animate-none"
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like an assessment setup page: an optional header, dots, a page of sections and the footer pinned to the bottom. */
export function AssessmentSetupPageSkeleton({
  chapterCount,
  hasHeader,
}: AssessmentSetupPageSkeletonProps) {
  return (
    <div
      data-layout="fill"
      aria-busy="true"
      className="flex w-full flex-1 flex-col gap-6"
    >
      <span className="sr-only">Loading</span>
      {hasHeader ? <HeaderSkeleton /> : null}
      <div className="flex flex-1 flex-col">
        <DotStepperSkeleton chapterCount={chapterCount} />
        <ChapterBodySkeleton />
        <FooterSkeleton />
      </div>
    </div>
  );
}
