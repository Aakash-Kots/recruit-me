import { CandidateVerdictBadge } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-verdict-badge";
import {
  EXAMPLE_CARD_SECTION_LABELS,
  EXAMPLE_PIPELINE_BAR_LABEL,
  EXAMPLE_SEARCH,
} from "@/lib/constants/example-cards";
import { AvatarSize } from "@/lib/enums/avatar";
import { cn } from "@/lib/helpers/common/cn";
import { ExampleCardSection } from "@/shared-components/example-card-section";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Positional, like a chart legend: the bar only shows proportion, never meaning.
const PIPELINE_SEGMENT_CLASSES = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The example query, set like a prompt. */
function ExampleSearchQuery() {
  return (
    <div className="border-border border-b p-4">
      <p className="border-input bg-background flex items-center gap-2 rounded-md border px-3 py-2.5 font-mono text-xs">
        <span aria-hidden className="text-primary font-semibold">
          &gt;
        </span>
        {EXAMPLE_SEARCH.query}
      </p>
    </div>
  );
}

/** The ranked example candidates, each with the neutral verdict on their top claim. */
function ExampleSearchResults() {
  return (
    <ul>
      {EXAMPLE_SEARCH.results.map(({ name, topClaim, score }) => (
        <li
          key={name}
          className="border-border grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-3 not-first:border-t"
        >
          <UserAvatar name={name} image={null} size={AvatarSize.Md} />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="flex flex-wrap items-center gap-2 text-xs">
              <CandidateVerdictBadge verdict={topClaim.verdict} />
              {topClaim.claim}
            </p>
          </div>
          <span className="font-mono text-base font-semibold tabular-nums">
            {score}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A static bar of leads per stage with its one-line summary. */
function ExamplePipelineRow() {
  return (
    <ExampleCardSection label={EXAMPLE_CARD_SECTION_LABELS.pipeline}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div
          role="img"
          aria-label={EXAMPLE_PIPELINE_BAR_LABEL}
          className="bg-muted flex h-2 gap-0.5 overflow-hidden rounded-full"
        >
          {EXAMPLE_SEARCH.pipelineSegments.map((segment, index) => (
            <span
              key={segment.stageName}
              style={{ flexGrow: segment.leadCount }}
              className={cn("block", PIPELINE_SEGMENT_CLASSES[index])}
            />
          ))}
        </div>
        <span className="text-muted-foreground text-xs">
          {EXAMPLE_SEARCH.pipelineSummary}
        </span>
      </div>
    </ExampleCardSection>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A static, made-up search showing what a company workspace does, with company-view verdicts. */
export function ExampleSearchCard() {
  return (
    <div className="border-border bg-background rounded-md border shadow-xs">
      <ExampleSearchQuery />
      <ExampleSearchResults />
      <ExamplePipelineRow />
    </div>
  );
}
