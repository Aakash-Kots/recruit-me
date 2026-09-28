"use client";

import { CaretDown } from "@phosphor-icons/react";
import { CandidateCardReveal } from "@/app/org/[orgSlug]/search/components/candidate-card-reveal";
import { CandidateVerdictBadge } from "@/app/org/[orgSlug]/search/components/candidate-verdict-badge";
import { SearchResultEvidence } from "@/app/org/[orgSlug]/search/components/search-result-evidence";
import { SearchScoreBar } from "@/app/org/[orgSlug]/search/components/search-score-bar";
import { SendAssessmentControl } from "@/app/org/[orgSlug]/search/components/send-assessment-control";
import { SEARCH_CANDIDATE_CARD_VERDICT_LIMIT } from "@/lib/constants/search-terminal";
import { AvatarSize } from "@/lib/enums/avatar";
import { cn } from "@/lib/helpers/common/cn";
import { buildCandidateFacts } from "@/lib/helpers/search/build-candidate-facts";
import { selectDistinctVerdicts } from "@/lib/helpers/search/select-distinct-verdicts";
import type { SearchTerminalVerdict } from "@/lib/schemas";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import type { SendAssessmentContext } from "@/lib/types/roles";
import type { TerminalResultLine } from "@/lib/types/search-terminal";
import { Button } from "@/shadcn-components/button";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchResultRowProps = {
  line: TerminalResultLine;
  isEvidenceOpen: boolean;
  /** True for the signed-in user's own profile, which search does not exclude. */
  isViewer: boolean;
  sendAssessment: SendAssessmentContext;
  onToggleEvidence: (lineId: string) => void;
  onRoleCandidateAdded: (lineId: string, roleCandidate: CandidateRoleSummary) => void;
};

type SearchResultVerdictChipsProps = {
  verdicts: SearchTerminalVerdict[];
  /** The N in `open N`, so the overflow line can name the command showing the rest. */
  ordinal: number;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A sentence rather than nothing: silence would read as a judgement of the
// person, when it only says no claim of theirs bore on this query.
function SearchResultVerdictChips({
  verdicts,
  ordinal,
}: SearchResultVerdictChipsProps) {
  if (verdicts.length === 0) {
    return (
      <p className="text-muted-foreground text-xs text-pretty">
        No claims from this resume bore on this query, so nothing was checked for
        it.
      </p>
    );
  }

  const distinct = selectDistinctVerdicts(verdicts);
  const shown = distinct.slice(0, SEARCH_CANDIDATE_CARD_VERDICT_LIMIT);
  const remaining = distinct.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {shown.map((verdict) => (
        <span
          key={verdict.profileClaimId}
          className="inline-flex items-center gap-1.5 text-xs"
        >
          <CandidateVerdictBadge verdict={verdict.verdict} />
          <span className="text-muted-foreground">{verdict.subject}</span>
        </span>
      ))}
      {remaining > 0 ? (
        <span className="text-muted-foreground text-xs">
          {remaining} more {remaining === 1 ? "claim" : "claims"} — type{" "}
          <code className="font-mono">open {ordinal}</code>
        </span>
      ) : null}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One ranked person as a box row, with their evidence expanding beneath it. */
export function SearchResultRow({
  line,
  isEvidenceOpen,
  isViewer,
  sendAssessment,
  onToggleEvidence,
  onRoleCandidateAdded,
}: SearchResultRowProps) {
  const { result, ordinal } = line;
  const evidenceId = `${line.id}:evidence`;
  const facts = buildCandidateFacts(result);

  return (
    <CandidateCardReveal ordinal={ordinal}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-3 px-4 py-3.5 md:grid-cols-[1.5rem_auto_minmax(10rem,1fr)_7rem_minmax(0,13rem)]">
        <span className="text-muted-foreground hidden pt-1.5 text-right font-mono text-sm md:block">
          {ordinal}
        </span>
        <UserAvatar name={result.name} image={null} size={AvatarSize.Md} />

        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-sm font-semibold">
              <span className="text-muted-foreground font-mono font-normal md:hidden">
                {ordinal}.{" "}
              </span>
              {result.name}
            </h3>
            {isViewer ? (
              <span className="text-muted-foreground text-xs">(you)</span>
            ) : null}
          </div>
          {facts.length > 0 ? (
            <p className="text-muted-foreground text-xs text-pretty">
              {facts.join(" · ")}
            </p>
          ) : null}
          <SearchResultVerdictChips
            verdicts={result.claimVerdicts}
            ordinal={ordinal}
          />
        </div>

        <div className="col-span-2 md:col-span-1 md:pt-1">
          <SearchScoreBar
            finalScore={result.finalScore}
            breakdown={result.scoreBreakdown}
          />
        </div>

        <div className="col-span-2 flex flex-wrap items-start justify-start gap-1.5 md:col-span-1 md:flex-col md:items-end">
          <SendAssessmentControl
            candidateProfileId={result.candidateProfileId}
            sendAssessment={sendAssessment}
            roleCandidates={line.roleCandidates}
            onRoleCandidateAdded={(roleCandidate) => onRoleCandidateAdded(line.id, roleCandidate)}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isEvidenceOpen}
            aria-controls={evidenceId}
            onClick={() => onToggleEvidence(line.id)}
            className="cursor-pointer"
          >
            {isEvidenceOpen ? "Hide evidence" : "Show evidence"}
            <CaretDown
              aria-hidden
              className={cn(
                "size-3.5 transition-transform",
                isEvidenceOpen && "rotate-180",
              )}
            />
          </Button>
        </div>
      </div>

      {isEvidenceOpen ? (
        <SearchResultEvidence id={evidenceId} result={result} />
      ) : null}
    </CandidateCardReveal>
  );
}
