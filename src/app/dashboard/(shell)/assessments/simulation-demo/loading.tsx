import { AppRoute } from "@/lib/enums/routes";
import { Skeleton } from "@/shadcn-components/skeleton";
import { FullScreenFrame } from "@/shared-components/full-screen-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Framed like the invitation it stands in for, so the sidebar never flashes in first.
/** Placeholder shaped like the invitation's stepper, brief, and summary rail while the demo renders. */
export default function SimulationAssessmentDemoLoading() {
  return (
    <FullScreenFrame
      back={{ href: AppRoute.Assessments, label: "Assessments" }}
      columnClassName="max-w-5xl"
    >
      <div aria-busy="true" className="flex w-full flex-1 flex-col gap-8">
        <span className="sr-only">Loading</span>
        <div className="flex items-start gap-3">
          <Skeleton
            aria-hidden
            className="size-9 rounded-full motion-reduce:animate-none"
          />
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex h-9 items-center">
              <Skeleton
                aria-hidden
                className="h-1.5 w-full rounded-full motion-reduce:animate-none"
              />
            </div>
            <Skeleton
              aria-hidden
              className="h-3 w-40 motion-reduce:animate-none"
            />
          </div>
          <Skeleton
            aria-hidden
            className="size-9 rounded-full motion-reduce:animate-none"
          />
        </div>

        <div className="grid flex-1 gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <Skeleton
                aria-hidden
                className="h-3 w-24 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-8 w-96 max-w-full motion-reduce:animate-none"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton
                aria-hidden
                className="h-4 w-full motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-11/12 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-3/4 motion-reduce:animate-none"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton
                aria-hidden
                className="h-5 w-32 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-full motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-5/6 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-2/3 motion-reduce:animate-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-5 rounded-xl border px-6 py-6 lg:self-start">
            <Skeleton
              aria-hidden
              className="h-7 w-32 motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-4 w-full motion-reduce:animate-none"
            />
            <div className="flex flex-col gap-2.5">
              <Skeleton
                aria-hidden
                className="h-4 w-full motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-5/6 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-4/5 motion-reduce:animate-none"
              />
              <Skeleton
                aria-hidden
                className="h-4 w-3/4 motion-reduce:animate-none"
              />
            </div>
            <Skeleton
              aria-hidden
              className="h-9 w-full rounded-full motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-9 w-full rounded-full motion-reduce:animate-none"
            />
          </div>
        </div>
      </div>
    </FullScreenFrame>
  );
}
