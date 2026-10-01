import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { ASSESSMENT_EVAL_MILESTONE_LABELS } from "@/lib/constants/assessment-evals";
import { ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE } from "@/lib/constants/assessment-recordings";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import { highlightCode } from "@/lib/helpers/code-highlighting/highlight-code";
import { resolveLanguageFromPath } from "@/lib/helpers/code-highlighting/resolve-code-language";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type {
  AssessmentEvalCitationView,
  EvalReportEvidence,
} from "@/lib/types/assessment-evals";
import type { AssessmentRecordingPlayback } from "@/lib/types/assessment-recordings";
import { HighlightedCode } from "@/shared-components/highlighted-code";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalEvidenceContentProps = {
  evidence: EvalReportEvidence;
  displayTimeZone: string;
  /** The work-session recording a moment sits on; null when there is none. */
  recording: AssessmentRecordingPlayback | null;
};

type CitationBodyProps = Omit<EvalEvidenceContentProps, "evidence"> & {
  citation: AssessmentEvalCitationView;
};

type GitHubLinkProps = {
  href: string | null;
  label: string;
};

type CodeEvidenceProps = {
  href: string | null;
  path: string;
  /** Where in the file: a hunk header, or a line range. */
  locator: string;
  quote: string;
};

type QuotedEvidenceProps = {
  heading: string;
  text: string;
};

type EvidenceFactProps = {
  heading: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Without a repository there is nowhere to link, so the line is left out.
function GitHubLink({ href, label }: GitHubLinkProps) {
  if (href === null) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-muted-foreground hover:text-foreground inline-flex w-fit cursor-pointer items-center gap-1 text-xs font-medium transition-colors"
    >
      {label}
      <ArrowSquareOut aria-hidden className="size-3" />
    </a>
  );
}

// Unclamped, unlike the old inline list: the pane is where a reviewer reads the code.
async function CodeEvidence({ href, path, locator, quote }: CodeEvidenceProps) {
  const lines = await highlightCode({
    code: quote,
    language: resolveLanguageFromPath(path),
  });

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="font-mono text-xs break-all">
        {path} <span className="text-muted-foreground">{locator}</span>
      </p>
      <pre className="bg-muted rounded-lg p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
        <code>
          <HighlightedCode lines={lines} />
        </code>
      </pre>
      <GitHubLink href={href} label="Open on GitHub" />
    </div>
  );
}

function QuotedEvidence({ heading, text }: QuotedEvidenceProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">{heading}</p>
      <blockquote className="bg-muted/50 rounded-lg border-l-2 p-3 text-sm whitespace-pre-wrap text-pretty">
        {text}
      </blockquote>
    </div>
  );
}

function EvidenceFact({ heading, children }: EvidenceFactProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{heading}</p>
      <div className="text-sm text-pretty">{children}</div>
    </div>
  );
}

function CitationBody({
  citation,
  displayTimeZone,
  recording,
}: CitationBodyProps) {
  switch (citation.kind) {
    case EvalCitationKind.Code:
      return (
        <CodeEvidence
          href={citation.href}
          path={citation.path}
          locator={citation.hunkHeader}
          quote={citation.quote}
        />
      );
    case EvalCitationKind.CodeLines:
      return (
        <CodeEvidence
          href={citation.href}
          path={citation.path}
          locator={
            citation.startLine === citation.endLine
              ? `L${citation.startLine}`
              : `L${citation.startLine}–L${citation.endLine}`
          }
          quote={citation.quote}
        />
      );
    case EvalCitationKind.Prompt:
      return (
        <QuotedEvidence
          heading={`Prompt · ${formatTimeOfDay({ value: citation.occurredAt, timeZone: displayTimeZone })}`}
          text={citation.text}
        />
      );
    case EvalCitationKind.Message:
      return (
        <QuotedEvidence heading="Agent transcript" text={citation.snippet} />
      );
    case EvalCitationKind.Event:
      return (
        <EvidenceFact
          heading={`Session event · ${formatTimeOfDay({ value: citation.occurredAt, timeZone: displayTimeZone })}`}
        >
          <span className="font-mono">{citation.eventKind}</span>
        </EvidenceFact>
      );
    case EvalCitationKind.Commit:
      return (
        <EvidenceFact heading="Commit">
          <div className="flex flex-col gap-2">
            <p>
              <span className="font-mono text-xs">
                {citation.sha.slice(0, SHORT_SHA_LENGTH)}
              </span>{" "}
              {citation.subject}
            </p>
            <GitHubLink href={citation.href} label="Open on GitHub" />
          </div>
        </EvidenceFact>
      );
    case EvalCitationKind.PullRequest:
      return (
        <EvidenceFact heading="Pull request">
          <div className="flex flex-col gap-2">
            <p>
              #{citation.number} {citation.title}
            </p>
            <GitHubLink href={citation.href} label="Open on GitHub" />
          </div>
        </EvidenceFact>
      );
    case EvalCitationKind.Milestone:
      return (
        <EvidenceFact heading="Milestone">
          {ASSESSMENT_EVAL_MILESTONE_LABELS[citation.milestone]} ·{" "}
          {formatDateTime({ value: citation.at, timeZone: displayTimeZone })}
        </EvidenceFact>
      );
    case EvalCitationKind.RecordingMoment:
      return (
        <EvidenceFact
          heading={`On screen at ${
            recording === null
              ? formatTimeOfDay({
                  value: citation.at,
                  timeZone: displayTimeZone,
                })
              : formatRecordingOffset({
                  at: citation.at,
                  clockStartedAt: recording.clockWindow.startedAt,
                })
          }`}
        >
          <div className="flex flex-col gap-1">
            <p>{citation.label}</p>
            {recording?.stamp?.footageDeletedAt == null ? null : (
              <p className="text-muted-foreground text-xs">
                {ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE}
              </p>
            )}
          </div>
        </EvidenceFact>
      );
    case EvalCitationKind.Unresolved:
      return (
        <EvidenceFact heading="Not found">
          <span className="text-muted-foreground">
            <span className="font-mono text-xs">{citation.key}</span> no longer
            names anything on this assessment.
          </span>
        </EvidenceFact>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Drawn on the server, so code arrives highlighted and the pane only swaps nodes.
/** One citation in full for the evidence pane, under the claim or dimension it backs. */
export function EvalEvidenceContent({
  evidence,
  ...context
}: EvalEvidenceContentProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs">Cited for</p>
        <p className="text-sm font-medium text-pretty">{evidence.context}</p>
      </div>
      <CitationBody citation={evidence.citation} {...context} />
    </div>
  );
}
