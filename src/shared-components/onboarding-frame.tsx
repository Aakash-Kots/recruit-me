import type { ReactNode } from "react";
import Link from "next/link";
import { OnboardingSignOutButton } from "@/shared-components/onboarding-sign-out-button";
import { AppRoute } from "@/lib/enums/routes";
import { BrandMark } from "@/shared-components/brand-mark";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OnboardingFrameProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Wider than EntryFrame's single column: holds two cards side by side, and gives
// the workspace-name step room to read as a step rather than a form.
/** Full-bleed frame for onboarding steps: mark top-left, theme and sign-out top-right, content centred. */
export function OnboardingFrame({ children }: OnboardingFrameProps) {
  return (
    <main className="bg-background relative flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <Link
          href={AppRoute.Landing}
          className="focus-visible:ring-ring/50 cursor-pointer rounded-md outline-none focus-visible:ring-[3px]"
        >
          <BrandMark hasWordmark />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <OnboardingSignOutButton />
        </div>
      </header>
      <div className="flex flex-1 items-center justify-center px-6 pb-16">
        <div className="flex w-full max-w-2xl flex-col items-center gap-8">
          {children}
        </div>
      </div>
    </main>
  );
}
