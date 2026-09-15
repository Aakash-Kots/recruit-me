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
  /** A side pane beside the column on wide screens, hidden below them. */
  aside?: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Top-aligned rather than centred, so a banner or inline error appearing in
// the column pushes content down instead of sliding everything up.
/** The narrow column for pages a visitor meets before a workspace: mark, theme toggle, content. */
export function EntryFrame({ children, aside }: EntryFrameProps) {
  const columnClassName =
    "bg-background relative flex min-h-screen justify-center px-6 pt-14 pb-10";
  const columnContent = (
    <>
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
    </>
  );

  if (aside === undefined) {
    return <main className={columnClassName}>{columnContent}</main>;
  }

  // The named group lets the aside follow state marked inside the column,
  // so neither side has to hold the other's state.
  return (
    <main className="group/entry bg-background grid lg:grid-cols-2">
      <div className={columnClassName}>{columnContent}</div>
      <aside className="bg-muted/40 border-border hidden border-l px-12 pt-14 pb-10 lg:block">
        {aside}
      </aside>
    </main>
  );
}
