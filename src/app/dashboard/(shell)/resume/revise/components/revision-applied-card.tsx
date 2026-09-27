"use client";
import Link from "next/link";
import { CheckCircle, House } from "@phosphor-icons/react";
import { AppRoute } from "@/lib/enums/routes";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The success state after a revision is promoted to the live resume. */
export function RevisionAppliedCard() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CheckCircle weight="fill" className="text-primary size-5" />
          <CardTitle className="text-base">Your resume is updated</CardTitle>
        </div>
        <CardDescription>
          Your edited resume is now live. The claims you changed are being
          re-checked against your GitHub history; the ones you kept stay as they
          were.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <PrimaryCtaButton asChild className="w-fit cursor-pointer">
          <Link href={AppRoute.Resume}>
            <House weight="fill" />
            Back to resume
          </Link>
        </PrimaryCtaButton>
      </CardContent>
    </Card>
  );
}
