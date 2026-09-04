import type { ReactNode } from "react";
import Link from "next/link";
import { GithubLogo } from "@phosphor-icons/react/ssr";
import { AppRoute } from "@/lib/enums/routes";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgEntryFrameProps = {
  title: string;
  description: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The pages that create or join a workspace have no workspace to frame them,
// so they share one centred card instead of the sidebar shell.
/** Centred card for the workspace entry pages: create, join, and invitations. */
export function OrgEntryFrame({
  title,
  description,
  children,
}: OrgEntryFrameProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <Link
        href={AppRoute.Dashboard}
        className="flex cursor-pointer items-center gap-2 font-mono text-sm font-semibold tracking-tight"
      >
        <GithubLogo weight="fill" className="text-primary size-5" />
        recruit-me
      </Link>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}
