import type { Icon } from "@phosphor-icons/react";
import {
  ClipboardText,
  HourglassMedium,
  Package,
  Path,
  Sparkle,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { SectionDetailsLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { ASSESSMENT_DETAIL_SECTION_LABELS } from "@/lib/constants/assessments";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { cn } from "@/lib/helpers/common/cn";
import type { AssessmentSectionPill } from "@/lib/types/assessments";
import { GlassmorphicCard } from "@/shared-components/glassmorphic-card";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentAnswerCardProps =
  | {
      variant: AssessmentAnswerCardVariant.Content;
      section: AssessmentDetailSection;
      /** The one-line answer under the title, or null when the visual leads. */
      answer: string | null;
      pill: AssessmentSectionPill | null;
      /** The card's single visual, such as a time bar or habit chips. */
      children?: ReactNode;
      /** A quiet line in the footer, beside the details link. */
      footnote?: ReactNode;
      /** A call to action in place of the details link, such as Score. */
      action?: ReactNode;
    }
  | {
      variant: AssessmentAnswerCardVariant.Pending;
      section: AssessmentDetailSection;
      pill: AssessmentSectionPill;
      /** When the card will fill, or why it never will. */
      note: string;
    };

type CardHeadingProps = {
  section: AssessmentDetailSection;
  pill: AssessmentSectionPill | null;
  isPending: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECTION_ICONS: Record<AssessmentDetailSection, Icon> = {
  [AssessmentDetailSection.Delivered]: Package,
  [AssessmentDetailSection.Approach]: Path,
  [AssessmentDetailSection.WorkingWithAi]: Sparkle,
  [AssessmentDetailSection.Review]: ClipboardText,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CardHeading({ section, pill, isPending }: CardHeadingProps) {
  const SectionIcon = SECTION_ICONS[section];

  return (
    <div className="flex items-center gap-2">
      <SectionIcon
        aria-hidden
        className="text-muted-foreground size-4 shrink-0"
      />
      <h2
        className={cn(
          "text-sm font-medium",
          isPending && "text-muted-foreground",
        )}
      >
        {ASSESSMENT_DETAIL_SECTION_LABELS[section]}
      </h2>
      {pill === null ? null : (
        <span className="ml-auto">
          <StatusLabel tone={pill.tone} label={pill.label} />
        </span>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Each card answers one recruiter question on its own; nothing links them, so
// they sit side by side rather than in an order that would imply a sequence.
/** One recruiter question on the overview board: its answer, one visual, and a way into the detail. */
export function AssessmentAnswerCard(props: AssessmentAnswerCardProps) {
  const { section } = props;

  if (props.variant === AssessmentAnswerCardVariant.Pending) {
    return (
      <section
        aria-label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
        className="flex h-full flex-col gap-3 rounded-xl border border-dashed p-4"
      >
        <CardHeading section={section} pill={props.pill} isPending />
        <p className="text-muted-foreground flex items-start gap-1.5 text-sm text-pretty">
          <HourglassMedium aria-hidden className="mt-0.5 size-4 shrink-0" />
          {props.note}
        </p>
      </section>
    );
  }

  return (
    <GlassmorphicCard variant={GlassmorphicCardVariant.Custom}>
      <section
        aria-label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
        className="flex h-full flex-col gap-4"
      >
        <CardHeading section={section} pill={props.pill} isPending={false} />
        {props.answer === null ? null : (
          <p className="text-base font-medium text-pretty">{props.answer}</p>
        )}
        {props.children}
        <div className="mt-auto flex min-h-6 items-center justify-between gap-3 pt-1">
          <span className="text-muted-foreground min-w-0 text-xs">
            {props.footnote}
          </span>
          {props.action ?? (
            <SectionDetailsLink
              section={section}
              label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
            />
          )}
        </div>
      </section>
    </GlassmorphicCard>
  );
}
