import { OnboardingFrame } from "@/shared-components/onboarding-frame";
import { INTENT_OPTION_ORDER } from "@/lib/constants/onboarding";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the picker's heading and two intent cards while it loads. */
export default function WelcomeLoading() {
  return (
    <OnboardingFrame>
      <div aria-busy="true" className="flex w-full flex-col items-center gap-8">
        <span className="sr-only">Loading</span>
        <div className="flex w-full flex-col items-center gap-2">
          <Skeleton aria-hidden className="h-9 w-80 max-w-full motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-96 max-w-full motion-reduce:animate-none" />
        </div>
        <div className="grid w-full gap-4 sm:grid-cols-2">
          {INTENT_OPTION_ORDER.map((intent) => (
            <Skeleton
              key={intent}
              aria-hidden
              className="h-44 w-full rounded-xl motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    </OnboardingFrame>
  );
}
