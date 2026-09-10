import Link from "next/link";
import { ArrowRight, Sparkle } from "@phosphor-icons/react/ssr";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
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

/** Upsell into the analyse-edit-preview-apply flow from the resume tab. */
export function ResumeRevisionCta() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Sparkle weight="fill" className="text-primary size-5" />
          <CardTitle className="text-base">Improve your profile</CardTitle>
        </div>
        <CardDescription>
          Analyse your resume for concrete improvements, edit it here, and set
          the polished version as your live resume.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <Button asChild className="w-fit cursor-pointer">
          <Link href={AppRoute.ResumeRevise}>
            Analyse &amp; improve
            <ArrowRight weight="bold" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
