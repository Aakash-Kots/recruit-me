import { Skeleton } from "@/shadcn-components/skeleton";
import { OnboardingFrame } from "@/shared-components/onboarding-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the company-context heading, drop area and footer buttons while they load. */
export default function CompanyContextOnboardingLoading() {
  return (
    <OnboardingFrame>
      <div aria-busy="true" className="flex w-full flex-col items-center gap-8">
        <span className="sr-only">Loading</span>
        <div className="flex w-full flex-col items-center gap-3">
          <Skeleton aria-hidden className="h-10 w-96 max-w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-md max-w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-80 max-w-full motion-reduce:animate-none" />
        </div>
        <Skeleton aria-hidden className="h-80 w-full rounded-xl motion-reduce:animate-none" />
        <div className="flex w-full items-center justify-between gap-3">
          <Skeleton aria-hidden className="h-4 w-56 rounded-sm motion-reduce:animate-none" />
          <div className="flex items-center gap-3">
            <Skeleton aria-hidden className="h-9 w-28 rounded-full motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-9 w-28 rounded-full motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </OnboardingFrame>
  );
}
