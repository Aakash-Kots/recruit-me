import type { ReactNode } from "react";
import Link from "next/link";
import { AppRoute } from "@/lib/enums/routes";
import { BrandMark } from "@/shared-components/brand-mark";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EntryFrameProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Top-aligned rather than centred, so a banner or inline error appearing in
// the column pushes content down instead of sliding everything up.
/** The narrow column for pages a visitor meets before a workspace: mark, theme toggle, content. */
export function EntryFrame({ children }: EntryFrameProps) {
  return (
    <main className="bg-background relative flex min-h-screen justify-center px-6 pt-14 pb-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="flex w-full max-w-88 flex-col items-center gap-4">
        <Link
          href={AppRoute.Landing}
          className="focus-visible:ring-ring/50 cursor-pointer rounded-md outline-none focus-visible:ring-[3px]"
        >
          <BrandMark hasWordmark={false} />
        </Link>
        {children}
      </div>
    </main>
  );
}
