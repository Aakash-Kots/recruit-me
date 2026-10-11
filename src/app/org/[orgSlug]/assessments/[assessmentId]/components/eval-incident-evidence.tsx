import {
  CodeEvidence,
  HighlightedCodeBlock,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/code-line-evidence";
import { EvalCrossLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-cross-link";
import { EvidenceFact } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/evidence-fact";
import { VERIFICATION_CATEGORY_LABELS } from "@/lib/constants/capture";
import {
  DIFF_LANGUAGE,
  PLAIN_TEXT_LANGUAGE,
} from "@/lib/constants/code-highlighting";
import {
  CAUGHT_MISTAKE_SIGNAL_LABELS,
  EVAL_INCIDENT_KIND_DESCRIPTIONS,
  EVAL_INCIDENT_KIND_LABELS,
  EVAL_INFERRED_ATTRIBUTION_BASES,
  EVAL_LINE_AUTHOR_LABELS,
} from "@/lib/constants/eval-incidents";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toIssueConcernEvidenceId } from "@/lib/helpers/eval-incidents/steering-report";
import type {
  EvalIncidentBaseEvidence,
  EvalIncidentEvidence,
  EvalIncidentVerifyFailure,
  HeadLineAttribution,
} from "@/lib/schemas";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalIncidentEvidenceContentProps = {
  incident: EvalIncidentView;
  displayTimeZone: string;
};

type IncidentKindBodyProps = {
  evidence: EvalIncidentEvidence;
};

type PatchExcerptProps = {
  heading: string;
  path: string | null;
  patch: string | null;
};

type IncidentAuthorProps = {
  attribution: HeadLineAttribution;
};

type IncidentPromptProps = {
  evidence: EvalIncidentBaseEvidence;
  displayTimeZone: string;
};

type IncidentFailureProps = {
  failure: EvalIncidentVerifyFailure;
};

type TextListProps = {
  heading: string;
  items: readonly string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function listIncidentFacts(evidence: EvalIncidentEvidence): string[] {
  switch (evidence.kind) {
    case EvalIncidentKind.ShippedIssue:
    case EvalIncidentKind.TestTampering:
      return evidence.revertedLater ? ["Reverted later in the session"] : [];
    case EvalIncidentKind.CaughtMistake:
      return evidence.removedLineCount === null
        ? []
        : [`${pluralize(evidence.removedLineCount, "line")} taken out`];
    case EvalIncidentKind.AgentFailure:
      return [
        ...(evidence.turnOutcome === null ? [] : ["The turn stopped early"]),
        evidence.resolved ? "Fixed later in the session" : "Never fixed",
      ];
    case EvalIncidentKind.FalseSuccess:
      return [evidence.resolved ? "Fixed later in the session" : "Never fixed"];
    case EvalIncidentKind.LargeChange:
      return [
        `${pluralize(evidence.linesAdded, "line")} added across ${pluralize(evidence.paths.length, "file")}`,
        evidence.verifiedBeforeNextPrompt
          ? "Checked before the next prompt"
          : "Not checked before the next prompt",
      ];
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PatchExcerpt({ heading, path, patch }: PatchExcerptProps) {
  if (patch === null) return null;

  return (
    <EvidenceFact heading={heading}>
      <div className="flex min-w-0 flex-col gap-2">
        {path === null ? null : (
          <p className="font-mono text-xs break-all">{path}</p>
        )}
        <HighlightedCodeBlock code={patch} language={DIFF_LANGUAGE} />
      </div>
    </EvidenceFact>
  );
}

function IncidentAuthor({ attribution }: IncidentAuthorProps) {
  const qualifiers = [
    ...(attribution.attributionBasis !== null &&
    EVAL_INFERRED_ATTRIBUTION_BASES.has(attribution.attributionBasis)
      ? ["attribution inferred"]
      : []),
    ...(attribution.hasUnknownLines ? ["some lines untraced"] : []),
  ];

  return (
    <EvidenceFact heading="Who wrote it">
      {EVAL_LINE_AUTHOR_LABELS[attribution.author]}
      {qualifiers.length === 0 ? null : (
        <span className="text-muted-foreground">
          {" "}
          · {qualifiers.join(" · ")}
        </span>
      )}
    </EvidenceFact>
  );
}

function IncidentFailure({ failure }: IncidentFailureProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs">
        <span className="text-muted-foreground">
          {VERIFICATION_CATEGORY_LABELS[failure.category]}
        </span>
        {failure.command === null ? null : (
          <span className="font-mono break-all"> {failure.command}</span>
        )}
      </p>
      {failure.outputTail === null ? null : (
        <HighlightedCodeBlock
          code={failure.outputTail}
          language={PLAIN_TEXT_LANGUAGE}
        />
      )}
    </div>
  );
}

function TextList({ heading, items }: TextListProps) {
  if (items.length === 0) return null;

  return (
    <EvidenceFact heading={heading}>
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item} className="font-mono text-xs break-all">
            {item}
          </li>
        ))}
      </ul>
    </EvidenceFact>
  );
}

function IncidentKindBody({ evidence }: IncidentKindBodyProps) {
  switch (evidence.kind) {
    case EvalIncidentKind.ShippedIssue: {
      const concernEvidenceId = toIssueConcernEvidenceId(evidence.issueId);
      return (
        <>
          <EvidenceFact heading="The issue">
            <div className="flex flex-col gap-2">
              <p>{evidence.title}</p>
              {concernEvidenceId === null ? null : (
                <EvalCrossLink
                  eval={AssessmentEval.Code}
                  evidenceId={concernEvidenceId}
                  label="See the issue in Code"
                />
              )}
            </div>
          </EvidenceFact>
          <IncidentAuthor attribution={evidence.attribution} />
          {evidence.citations.map((citation) => (
            <CodeEvidence
              key={`${citation.path}:${citation.startLine}`}
              href={null}
              path={citation.path}
              locator={
                citation.startLine === citation.endLine
                  ? `L${citation.startLine}`
                  : `L${citation.startLine}–L${citation.endLine}`
              }
              quote={citation.quote}
            />
          ))}
        </>
      );
    }
    case EvalIncidentKind.CaughtMistake:
      return (
        <>
          <EvidenceFact heading="How it was caught">
            {CAUGHT_MISTAKE_SIGNAL_LABELS[evidence.signal]}
            {evidence.deniedReason === null ? null : (
              <span className="text-muted-foreground">
                {" "}
                · “{evidence.deniedReason}”
              </span>
            )}
          </EvidenceFact>
          <PatchExcerpt
            heading="What the agent proposed"
            path={evidence.path}
            patch={evidence.proposedPatchExcerpt}
          />
          <PatchExcerpt
            heading="What changed it"
            path={null}
            patch={evidence.correctivePatchExcerpt}
          />
        </>
      );
    case EvalIncidentKind.AgentFailure:
      return (
        <EvidenceFact heading="What failed">
          <div className="flex flex-col gap-3">
            {evidence.failures.map((failure) => (
              <IncidentFailure key={failure.spanKey} failure={failure} />
            ))}
          </div>
        </EvidenceFact>
      );
    case EvalIncidentKind.FalseSuccess:
      return (
        <>
          <EvidenceFact heading="What failed">
            <IncidentFailure failure={evidence.failure} />
          </EvidenceFact>
          {evidence.finalReplyExcerpt === null ? null : (
            <EvidenceFact heading="What the agent said next">
              <p className="whitespace-pre-wrap">
                {evidence.finalReplyExcerpt}
              </p>
            </EvidenceFact>
          )}
        </>
      );
    case EvalIncidentKind.TestTampering:
      return (
        <>
          <EvidenceFact heading="Test file">
            <span className="font-mono text-xs break-all">{evidence.path}</span>
          </EvidenceFact>
          <TextList
            heading="Assertions removed"
            items={evidence.removedAssertions}
          />
          <TextList heading="Skips added" items={evidence.addedSkips} />
        </>
      );
    case EvalIncidentKind.LargeChange:
      return (
        <>
          <TextList heading="Files" items={evidence.paths} />
          <PatchExcerpt
            heading="The largest change"
            path={null}
            patch={evidence.patchExcerpt}
          />
        </>
      );
  }
}

function IncidentPrompt({ evidence, displayTimeZone }: IncidentPromptProps) {
  if (evidence.promptExcerpt === null && evidence.nextPromptExcerpt === null) {
    return null;
  }

  return (
    <>
      {evidence.promptExcerpt === null ? null : (
        <EvidenceFact heading="The prompt that started it">
          <p className="whitespace-pre-wrap">{evidence.promptExcerpt}</p>
        </EvidenceFact>
      )}
      {evidence.nextPromptExcerpt === null ? null : (
        <EvidenceFact
          heading={
            evidence.nextPromptAt === null
              ? "The next prompt"
              : `The next prompt · ${formatDateTime({ value: new Date(evidence.nextPromptAt), timeZone: displayTimeZone })}`
          }
        >
          <p className="whitespace-pre-wrap">{evidence.nextPromptExcerpt}</p>
        </EvidenceFact>
      )}
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One Steering incident in full for the evidence pane: what happened, the code, the prompts and what came after. */
export function EvalIncidentEvidenceContent({
  incident,
  displayTimeZone,
}: EvalIncidentEvidenceContentProps) {
  const { evidence } = incident;
  const facts = listIncidentFacts(evidence);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">
          {incident.key} {EVAL_INCIDENT_KIND_LABELS[evidence.kind]}
        </p>
        <p className="text-muted-foreground text-xs">
          {formatDateTime({
            value: incident.startedAt,
            timeZone: displayTimeZone,
          })}
        </p>
        <p className="text-muted-foreground text-sm text-pretty">
          {EVAL_INCIDENT_KIND_DESCRIPTIONS[evidence.kind]}
        </p>
      </div>
      <IncidentKindBody evidence={evidence} />
      <IncidentPrompt evidence={evidence} displayTimeZone={displayTimeZone} />
      {facts.length === 0 ? null : (
        <ul aria-label="What came after" className="flex flex-wrap gap-1.5">
          {facts.map((fact) => (
            <li
              key={fact}
              className="text-muted-foreground rounded-full border px-2.5 py-1 text-xs"
            >
              {fact}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
