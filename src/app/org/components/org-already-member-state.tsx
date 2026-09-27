import Link from "next/link";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { EntryFrame } from "@/shared-components/entry-frame";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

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
      <PrimaryCtaButton className="h-9.5 w-full" asChild>
        <Link href={buildOrgRoute({ slug: organizationSlug })}>
          Open workspace
        </Link>
      </PrimaryCtaButton>
    </EntryFrame>
  );
}
