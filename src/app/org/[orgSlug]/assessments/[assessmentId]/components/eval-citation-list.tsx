import type { ReactNode } from "react";
import { EvidenceLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { RecordingMomentJumpButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/recording-moment-jump-button";
import { ASSESSMENT_EVAL_MILESTONE_LABELS } from "@/lib/constants/assessment-evals";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { WORKBENCH_PROMPT_ANCHOR_PREFIX } from "@/lib/constants/workbench";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { AssessmentEvidenceTab } from "@/lib/enums/assessments";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import { highlightCode } from "@/lib/helpers/code-highlighting/highlight-code";
import { resolveLanguageFromPath } from "@/lib/helpers/code-highlighting/resolve-code-language";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type {
  AssessmentEvalCitationView,
  ObservedWorkflowRunDetail,
} from "@/lib/types/assessment-evals";
import { HighlightedCode } from "@/shared-components/highlighted-code";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalCitationListProps = {
  citations: AssessmentEvalCitationView[];
  displayTimeZone: string;
  /** The observed-workflow recording a moment is placed on; null for any other eval. */
  recording: ObservedWorkflowRunDetail | null;
};

type EvalCitationItemProps = {
  citation: AssessmentEvalCitationView;
  displayTimeZone: string;
  recording: ObservedWorkflowRunDetail | null;
};

type ExternalCitationLinkProps = {
  href: string | null;
  children: ReactNode;
};

type CodeCitationBlockProps = {
  href: string | null;
  path: string;
  /** Where in the file: a hunk header, or a line range. */
  locator: string;
  quote: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Without a repository there is nowhere to link, but the citation still reads.
function ExternalCitationLink({ href, children }: ExternalCitationLinkProps) {
  if (href === null)
    return <span className="text-muted-foreground">{children}</span>;

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-muted-foreground hover:text-foreground w-fit cursor-pointer transition-colors"
    >
      {children}
    </a>
  );
}

// Highlighted here on the server, so the quote paints coloured with no client work.
/** A cited file location, linked to GitHub, above the code it quotes. */
async function CodeCitationBlock({
  href,
  path,
  locator,
  quote,
}: CodeCitationBlockProps) {
  const lines = await highlightCode({
    code: quote,
    language: resolveLanguageFromPath(path),
  });

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <ExternalCitationLink href={href}>
        <span className="font-mono text-xs break-all">{path}</span>{" "}
        <span className="font-mono text-xs opacity-70">{locator}</span>
      </ExternalCitationLink>
      <code className="bg-muted line-clamp-3 rounded-md px-2 py-1 font-mono text-xs whitespace-pre-wrap">
        <HighlightedCode lines={lines} />
      </code>
    </div>
  );
}

function EvalCitationItem({
  citation,
  displayTimeZone,
  recording,
}: EvalCitationItemProps) {
  switch (citation.kind) {
    case EvalCitationKind.Code:
      return (
        <CodeCitationBlock
          href={citation.href}
          path={citation.path}
          locator={citation.hunkHeader}
          quote={citation.quote}
        />
      );
    case EvalCitationKind.CodeLines:
      return (
        <CodeCitationBlock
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
        <EvidenceLink
          tab={AssessmentEvidenceTab.Prompts}
          anchor={`${WORKBENCH_PROMPT_ANCHOR_PREFIX}${citation.eventId}`}
        >
          Prompt ·{" "}
          {formatTimeOfDay({
            value: citation.occurredAt,
            timeZone: displayTimeZone,
          })}{" "}
          — <q className="text-foreground">{citation.text}</q>
        </EvidenceLink>
      );
    case EvalCitationKind.Event:
      return (
        <span className="text-muted-foreground">
          <span className="font-mono text-xs">{citation.eventKind}</span> ·{" "}
          {formatTimeOfDay({
            value: citation.occurredAt,
            timeZone: displayTimeZone,
          })}
        </span>
      );
    case EvalCitationKind.Message:
      return (
        <EvidenceLink tab={AssessmentEvidenceTab.Transcripts} anchor={null}>
          Transcript —{" "}
          <span className="text-foreground">{citation.snippet}</span>
        </EvidenceLink>
      );
    case EvalCitationKind.Commit:
      return (
        <ExternalCitationLink href={citation.href}>
          <span className="font-mono text-xs">
            {citation.sha.slice(0, SHORT_SHA_LENGTH)}
          </span>{" "}
          {citation.subject}
        </ExternalCitationLink>
      );
    case EvalCitationKind.PullRequest:
      return (
        <ExternalCitationLink href={citation.href}>
          #{citation.number} {citation.title}
        </ExternalCitationLink>
      );
    case EvalCitationKind.Milestone:
      return (
        <span className="text-muted-foreground">
          {ASSESSMENT_EVAL_MILESTONE_LABELS[citation.milestone]} ·{" "}
          {formatDateTime({ value: citation.at, timeZone: displayTimeZone })}
        </span>
      );
    case EvalCitationKind.RecordingMoment:
      return (
        <span className="text-muted-foreground flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="font-mono text-xs tabular-nums">
              {recording === null
                ? formatTimeOfDay({ value: citation.at, timeZone: displayTimeZone })
                : formatRecordingOffset({
                    at: citation.at,
                    clockStartedAt: recording.clockStartedAt,
                  })}
            </span>{" "}
            · <span className="text-foreground">{citation.label}</span>
          </span>
          {recording === null ? null : (
            <RecordingMomentJumpButton
              at={citation.at}
              isFootageDeleted={recording.footageDeletedAt !== null}
            />
          )}
        </span>
      );
    case EvalCitationKind.Unresolved:
      return (
        <span className="text-muted-foreground">
          <span className="font-mono text-xs">{citation.key}</span> · not found
        </span>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The evidence one eval claim cites, each item linked to where it lives. */
export function EvalCitationList({
  citations,
  displayTimeZone,
  recording,
}: EvalCitationListProps) {
  if (citations.length === 0) return null;

  return (
    <ul className="flex flex-col gap-1.5 border-l pl-3 text-sm">
      {citations.map((citation, position) => (
        <li key={position} className="min-w-0">
          <EvalCitationItem
            citation={citation}
            displayTimeZone={displayTimeZone}
            recording={recording}
          />
        </li>
      ))}
    </ul>
  );
}
