import type { Metadata } from "next";
import Link from "next/link";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
import { EntryFrame } from "@/shared-components/entry-frame";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Page not found · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Also the boundary for workspaces the viewer isn't a member of, so the copy
// never claims the page is missing. Static: no session read.
/** The root 404, with ways back to the landing page, the profile and the workspaces. */
export default function NotFound() {
  return (
    <EntryFrame>
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-muted-foreground font-mono text-sm">404</p>
        <h1 className="text-[22px] font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="text-muted-foreground text-sm text-pretty">
          This page doesn&apos;t exist, or you don&apos;t have access to it.
        </p>
      </div>

      <div className="flex w-full flex-col gap-2">
        <PrimaryCtaButton className="h-9.5 w-full" asChild>
          <Link href={AppRoute.Landing}>Go home</Link>
        </PrimaryCtaButton>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-9.5" asChild>
            <Link href={AppRoute.Dashboard}>Your profile</Link>
          </Button>
          <Button variant="outline" className="h-9.5" asChild>
            <Link href={AppRoute.OrgRoot}>Your workspaces</Link>
          </Button>
        </div>
      </div>
    </EntryFrame>
  );
}
