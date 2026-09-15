import Link from "next/link";
import { ArrowRight, Sparkle } from "@phosphor-icons/react/ssr";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
import { ListBox, ListBoxHeader, ListBoxRow } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Upsell into the analyse-edit-preview-apply flow from the resume tab. */
export function ResumeRevisionCta() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Improve your resume" />
      <ListBoxRow>
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Sparkle aria-hidden weight="fill" className="text-primary size-5 shrink-0" />
            <p className="text-muted-foreground text-sm">
              Analyse your resume for concrete improvements, edit it here, and
              set the polished version as your live resume.
            </p>
          </div>
          <Button asChild size="sm" className="w-fit shrink-0 cursor-pointer">
            <Link href={AppRoute.ResumeRevise}>
              Analyse &amp; improve
              <ArrowRight weight="bold" />
            </Link>
          </Button>
        </div>
      </ListBoxRow>
    </ListBox>
  );
}
