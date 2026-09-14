import Link from "next/link";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgAlreadyMemberStateProps = {
  organizationName: string;
  organizationSlug: string;
  description: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Tells a viewer who already belongs to the workspace so, and opens it. */
export function OrgAlreadyMemberState({
  organizationName,
  organizationSlug,
  description,
}: OrgAlreadyMemberStateProps) {
  return (
    <EntryFrame>
      <OrgEntryHeading
        title={`You are already in ${organizationName}`}
        description={description}
      />
      <Button className="h-9.5 w-full" asChild>
        <Link href={buildOrgRoute({ slug: organizationSlug })}>
          Open workspace
        </Link>
      </Button>
    </EntryFrame>
  );
}
