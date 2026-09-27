import type { Icon } from "@phosphor-icons/react";
import {
  CheckCircle,
  ClipboardText,
  HourglassHigh,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { OVERVIEW_ATTENTION_LIMIT } from "@/lib/constants/organizations";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OverviewAttentionKind } from "@/lib/enums/organizations";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { OverviewAttentionItem } from "@/lib/types/organizations";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AttentionBoxProps = {
  orgSlug: string;
  /** Already ordered longest waiting first. */
  items: OverviewAttentionItem[];
};

type AttentionRowProps = {
  orgSlug: string;
  item: OverviewAttentionItem;
};

type AttentionRowCopy = {
  candidateName: string;
  href: string;
  detail: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ATTENTION_ICONS: Record<OverviewAttentionKind, Icon> = {
  [OverviewAttentionKind.AssessmentSubmitted]: ClipboardText,
  [OverviewAttentionKind.AssessmentOverdue]: HourglassHigh,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toAttentionRowCopy(
  orgSlug: string,
  item: OverviewAttentionItem,
): AttentionRowCopy {
  const { assessment } = item;
  const detailByKind: Record<typeof item.kind, string> = {
    [OverviewAttentionKind.AssessmentSubmitted]: `Submitted ${assessment.briefTitle}, ready to review`,
    [OverviewAttentionKind.AssessmentOverdue]:
      assessment.status === AssessmentStatus.Invited
        ? `Invitation to ${assessment.briefTitle} lapsed unanswered`
        : assessment.status === AssessmentStatus.Ready
          ? `${assessment.briefTitle} was never started`
          : `${assessment.briefTitle} is past its deadline`,
  };
  return {
    candidateName: assessment.candidateName,
    href: buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: assessment.id }),
    detail: detailByKind[item.kind],
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AttentionRow({ orgSlug, item }: AttentionRowProps) {
  const KindIcon = ATTENTION_ICONS[item.kind];
  const copy = toAttentionRowCopy(orgSlug, item);

  return (
    <ListBoxRow isInteractive>
      <KindIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          href={copy.href}
          className="focus-visible:ring-ring/50 w-fit cursor-pointer rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
        >
          {copy.candidateName}
        </Link>
        <span className="text-muted-foreground truncate text-sm">{copy.detail}</span>
      </div>
      <span className="text-muted-foreground shrink-0 font-mono text-xs">
        since {formatCalendarDate(item.since)}
      </span>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Work waiting on the team: submissions to review and lapsed deadlines. */
export function AttentionBox({ orgSlug, items }: AttentionBoxProps) {
  const visible = items.slice(0, OVERVIEW_ATTENTION_LIMIT);

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Needs your attention"
        count={items.length}
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={CheckCircle}
          title="Nothing needs you right now"
          description="Submitted assessments and lapsed deadlines show up here."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {visible.map((item) => (
            <AttentionRow
              key={`${item.kind}:${item.assessment.id}`}
              orgSlug={orgSlug}
              item={item}
            />
          ))}
        </ListBoxRows>
      )}

      {items.length > visible.length ? (
        <ListBoxFooter>
          Showing the {visible.length} longest waiting of {items.length}
        </ListBoxFooter>
      ) : null}
    </ListBox>
  );
}
