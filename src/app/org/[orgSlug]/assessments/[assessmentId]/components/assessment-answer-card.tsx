import type { Icon } from "@phosphor-icons/react";
import {
  ChatCircleText,
  Gauge,
  Package,
  Sparkle,
  Target,
  VideoCamera,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { SectionDetailsLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { ASSESSMENT_DETAIL_SECTION_LABELS } from "@/lib/constants/assessments";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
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
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECTION_ICONS: Record<AssessmentDetailSection, Icon> = {
  [AssessmentDetailSection.Outcomes]: Target,
  [AssessmentDetailSection.Delivered]: Package,
  [AssessmentDetailSection.WorkingWithAi]: Sparkle,
  [AssessmentDetailSection.Recording]: VideoCamera,
  [AssessmentDetailSection.FollowUp]: ChatCircleText,
  [AssessmentDetailSection.Evals]: Gauge,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CardHeading({ section, pill }: CardHeadingProps) {
  const SectionIcon = SECTION_ICONS[section];

  return (
    <div className="flex items-center gap-2">
      <SectionIcon
        aria-hidden
        className="text-muted-foreground size-4 shrink-0"
      />
      <h2 className="text-sm font-medium">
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

  // A slim row: a card with nothing to show yet says so in one line.
  if (props.variant === AssessmentAnswerCardVariant.Pending) {
    const SectionIcon = SECTION_ICONS[section];
    return (
      <section
        aria-label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
        className="flex items-center gap-2 rounded-xl border border-dashed px-4 py-2.5"
      >
        <SectionIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0"
        />
        <h2 className="text-muted-foreground shrink-0 text-sm font-medium">
          {ASSESSMENT_DETAIL_SECTION_LABELS[section]}
        </h2>
        <p
          className="text-muted-foreground min-w-0 flex-1 truncate text-sm"
          title={props.note}
        >
          {props.note}
        </p>
        <span className="shrink-0">
          <StatusLabel tone={props.pill.tone} label={props.pill.label} />
        </span>
      </section>
    );
  }

  return (
    <GlassmorphicCard variant={GlassmorphicCardVariant.Custom}>
      <section
        aria-label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
        className="flex h-full flex-col gap-4"
      >
        <CardHeading section={section} pill={props.pill} />
        {props.answer === null ? null : (
          <p className="text-base font-medium text-pretty">{props.answer}</p>
        )}
        {props.children}
        <div className="mt-auto flex min-h-6 items-center justify-between gap-3 pt-1">
          <span className="text-muted-foreground min-w-0 text-xs">
            {props.footnote}
          </span>
          <SectionDetailsLink
            section={section}
            label={ASSESSMENT_DETAIL_SECTION_LABELS[section]}
          />
        </div>
      </section>
    </GlassmorphicCard>
  );
}
