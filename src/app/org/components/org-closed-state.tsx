import Link from "next/link";
import type { Icon } from "@phosphor-icons/react";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgClosedStateProps = {
  icon: Icon;
  title: string;
  description: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A join link or invitation that can no longer be used, with the way back to the profile. */
export function OrgClosedState({ icon, title, description }: OrgClosedStateProps) {
  return (
    <EntryFrame>
      <div className="w-full">
        <EmptyState
          icon={icon}
          title={title}
          description={description}
          placement={EmptyStatePlacement.Standalone}
          action={
            <Button variant="outline" asChild>
              <Link href={AppRoute.Dashboard}>Back to your profile</Link>
            </Button>
          }
        />
      </div>
    </EntryFrame>
  );
}
