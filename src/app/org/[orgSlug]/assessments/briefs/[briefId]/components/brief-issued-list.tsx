import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { AssessmentListRow } from "@/app/org/[orgSlug]/assessments/components/assessment-list-row";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { resolveEarliestRefreshAt } from "@/lib/helpers/assessments/resolve-earliest-refresh-at";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRows,
} from "@/shared-components/list-box";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefIssuedListProps = {
  orgSlug: string;
  assessments: AssessmentSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every assessment sent from this brief, newest activity first. */
export function BriefIssuedList({ orgSlug, assessments }: BriefIssuedListProps) {
  const serverNow = new Date();

  return (
    <ListBox>
      <RefreshAtInstant
        instant={resolveEarliestRefreshAt({ assessments, now: serverNow })}
        serverNow={serverNow}
      />
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Sent"
        count={assessments.length}
      />

      {assessments.length === 0 ? (
        <EmptyState
          icon={PaperPlaneTilt}
          title="Not sent yet"
          description="Once this brief is active, issue it to a lead from their page. Every assessment sent from it will be listed here."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {assessments.map((assessment) => (
            <AssessmentListRow
              key={assessment.id}
              orgSlug={orgSlug}
              assessment={assessment}
              hasBriefTitle={false}
            />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}
