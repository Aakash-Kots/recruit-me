import { Skeleton } from "@/shadcn-components/skeleton";
import { OnboardingFrame } from "@/shared-components/onboarding-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the name-your-workspace heading and its form card while it loads. */
export default function NewWorkspaceLoading() {
  return (
    <OnboardingFrame>
      <div aria-busy="true" className="flex w-full flex-col items-center gap-8">
        <span className="sr-only">Loading</span>
        <div className="flex w-full flex-col items-center gap-3">
          <Skeleton aria-hidden className="h-10 w-80 max-w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-md max-w-full motion-reduce:animate-none" />
        </div>
        <div className="border-border bg-card flex w-full max-w-xl flex-col gap-6 rounded-xl border p-6 sm:p-8">
          <div className="flex flex-col gap-2.5">
            <Skeleton aria-hidden className="h-5 w-36 motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-12 w-full motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-52 motion-reduce:animate-none" />
          </div>
          <Skeleton aria-hidden className="h-11 w-full rounded-lg motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-11 w-full rounded-full motion-reduce:animate-none" />
        </div>
      </div>
    </OnboardingFrame>
  );
}
