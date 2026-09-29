import { AppRoute } from "@/lib/enums/routes";
import { Skeleton } from "@/shadcn-components/skeleton";
import { FullScreenFrame } from "@/shared-components/full-screen-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Framed like every status's screen, so the sidebar never flashes in first. The
// status is unknown until the row is read, so this is the shape they share.
/** Placeholder shaped like an assessment's header and first cards while it renders. */
export default function CandidateAssessmentLoading() {
  return (
    <FullScreenFrame
      back={{ href: AppRoute.Assessments, label: "Assessments" }}
      columnClassName="max-w-5xl"
    >
      <div aria-busy="true" className="flex w-full flex-1 flex-col gap-6">
        <span className="sr-only">Loading</span>
        <div className="flex flex-col gap-2">
          <Skeleton aria-hidden className="h-3 w-24 motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-8 w-96 max-w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-32 motion-reduce:animate-none" />
        </div>

        <div className="flex flex-col gap-5 rounded-xl border px-6 py-6">
          <div className="flex items-start gap-3">
            <Skeleton aria-hidden className="size-10 rounded-xl motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton aria-hidden className="h-5 w-56 max-w-full motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-4 w-32 motion-reduce:animate-none" />
            </div>
          </div>
          <Skeleton aria-hidden className="h-1 w-full rounded-full motion-reduce:animate-none" />
          <div className="flex flex-col gap-4">
            <Skeleton aria-hidden className="h-4 w-3/5 motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-1/2 motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-2/5 motion-reduce:animate-none" />
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border px-6 py-6">
          <Skeleton aria-hidden className="h-4 w-32 motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-4 w-5/6 motion-reduce:animate-none" />
        </div>
      </div>
    </FullScreenFrame>
  );
}
