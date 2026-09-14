import {
  CLAIM_VERDICT_LABELS,
  CLAIM_VERDICT_TONES,
} from "@/lib/constants/claims";
import {
  CONTRIBUTION_LEVEL_CLASS,
  CONTRIBUTION_WEEK_COUNT,
} from "@/lib/constants/contributions";
import {
  EXAMPLE_CARD_SECTION_LABELS,
  EXAMPLE_CONTRIBUTION_GRAPH_LABEL,
  EXAMPLE_PROFILE,
} from "@/lib/constants/example-cards";
import { AvatarSize } from "@/lib/enums/avatar";
import { cn } from "@/lib/helpers/common/cn";
import { generateContributionGraph } from "@/lib/helpers/contributions/generate-contribution-graph";
import { ExampleCardSection } from "@/shared-components/example-card-section";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The last few weeks of a fixed, generated contribution graph, drawn once with no motion. */
function ExampleContributionStrip() {
  const { days } = generateContributionGraph({
    anchorDate: EXAMPLE_PROFILE.contributionAnchorDate,
    seed: EXAMPLE_PROFILE.contributionSeed,
  });
  const firstShownWeek =
    CONTRIBUTION_WEEK_COUNT - EXAMPLE_PROFILE.contributionWeekCount;

  return (
    <div
      role="img"
      aria-label={EXAMPLE_CONTRIBUTION_GRAPH_LABEL}
      className="grid grid-flow-col grid-rows-7 gap-0.75 self-start"
    >
      {days
        .filter((day) => day.weekIndex >= firstShownWeek)
        .map((day) => (
          <span
            key={day.date}
            className={cn(
              "size-2.25 rounded-[2px]",
              CONTRIBUTION_LEVEL_CLASS[day.level],
            )}
          />
        ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The candidate's own view of a profile, so verdicts keep their green / gray /
// red tones; the company-facing ExampleSearchCard keeps them neutral.
/** A static, made-up profile showing what GitHub and a resume turn into. */
export function ExampleProfileCard() {
  return (
    <div className="border-border bg-background rounded-md border shadow-xs">
      <div className="flex items-center gap-3 p-4">
        <UserAvatar
          name={EXAMPLE_PROFILE.name}
          image={null}
          size={AvatarSize.Lg}
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {EXAMPLE_PROFILE.name}
          </p>
          <p className="text-muted-foreground truncate font-mono text-xs">
            {EXAMPLE_PROFILE.handleAndLocation}
          </p>
        </div>
      </div>

      <ExampleCardSection label={EXAMPLE_CARD_SECTION_LABELS.github}>
        <div className="flex min-w-0 flex-col gap-2">
          <ExampleContributionStrip />
          <ul className="flex flex-wrap gap-1.5">
            {EXAMPLE_PROFILE.repositoryNames.map((repositoryName) => (
              <li
                key={repositoryName}
                className="border-border rounded-[5px] border px-1.75 py-0.5 font-mono text-xs"
              >
                {repositoryName}
              </li>
            ))}
          </ul>
        </div>
      </ExampleCardSection>

      <ExampleCardSection label={EXAMPLE_CARD_SECTION_LABELS.resume}>
        <p className="text-xs">
          {EXAMPLE_PROFILE.resumeRole}
          <br />
          <span className="text-muted-foreground">
            {EXAMPLE_PROFILE.resumeSummary}
          </span>
        </p>
      </ExampleCardSection>

      <ExampleCardSection label={EXAMPLE_CARD_SECTION_LABELS.verified}>
        <ul className="flex flex-col gap-1.5">
          {EXAMPLE_PROFILE.claims.map(({ claim, verdict }) => (
            <li
              key={claim}
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              <StatusLabel
                tone={CLAIM_VERDICT_TONES[verdict]}
                label={CLAIM_VERDICT_LABELS[verdict]}
              />
              {claim}
            </li>
          ))}
        </ul>
      </ExampleCardSection>
    </div>
  );
}
