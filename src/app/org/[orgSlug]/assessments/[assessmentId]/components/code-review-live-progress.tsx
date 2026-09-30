"use client";

import {
  CheckCircle,
  FileText,
  Flag,
  GearSix,
  type Icon,
  MagnifyingGlass,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { useCodeReviewProgressFeed } from "@/hooks/use-code-review-progress-feed";
import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  CODE_QUALITY_DIMENSIONS,
} from "@/lib/constants/assessment-evals";
import { EvalLevelMeterSize } from "@/lib/enums/assessment-evals";
import {
  CodeReviewActivityKind,
  CodeReviewProgressPhase,
} from "@/lib/enums/code-review";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CodeReviewProgressView } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CodeReviewLiveProgressProps = {
  runId: string;
  /** Shown until the stream's first view arrives, and whenever it stalls. */
  fallbackNote: string;
};

type LiveProgressProps = {
  progress: CodeReviewProgressView;
};

type ElapsedSinceProps = {
  startedAt: string;
};

type PreliminaryResultProps = {
  preview: NonNullable<CodeReviewProgressView["preview"]>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ELAPSED_TICK_MS = 1_000;

const ACTIVITY_ICONS: Record<CodeReviewActivityKind, Icon> = {
  [CodeReviewActivityKind.Setup]: GearSix,
  [CodeReviewActivityKind.Read]: FileText,
  [CodeReviewActivityKind.Search]: MagnifyingGlass,
  [CodeReviewActivityKind.Tool]: Wrench,
  [CodeReviewActivityKind.Warning]: WarningCircle,
  [CodeReviewActivityKind.Check]: CheckCircle,
  [CodeReviewActivityKind.Result]: Flag,
};

const DIMENSION_LABELS = new Map(
  CODE_QUALITY_DIMENSIONS.map((dimension) => [dimension.key, dimension.label]),
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The one line saying what the reviewer is doing right now. */
function describePhase(progress: CodeReviewProgressView): string {
  switch (progress.phase) {
    case CodeReviewProgressPhase.Queued:
      return "Queued for review";
    case CodeReviewProgressPhase.WaitingForCapacity:
      return progress.capacityRound === null || progress.maxRounds === null
        ? "Waiting for a review VM"
        : `Waiting for a review VM (round ${progress.capacityRound} of ${progress.maxRounds})`;
    case CodeReviewProgressPhase.Starting:
      return "Starting the review VM";
    case CodeReviewProgressPhase.Reviewing:
      return progress.currentFile === null
        ? "Reviewing the submission"
        : `Reading ${progress.currentFile}`;
    case CodeReviewProgressPhase.Finishing:
      return "Verifying the answer and storing the result";
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Ticks locally so the stream only has to send a view when the run changes.
function ElapsedSince({ startedAt }: ElapsedSinceProps) {
  const [now, setNow] = useState(() => Date.now());

  // The external system is the wall clock.
  useEffect(() => {
    const intervalId = window.setInterval(
      () => setNow(Date.now()),
      ELAPSED_TICK_MS,
    );
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <span>{formatDurationMs(Math.max(0, now - Date.parse(startedAt)))}</span>
  );
}

function PreliminaryResult({ preview }: PreliminaryResultProps) {
  return (
    <AssessmentDetailBlock title="Preliminary result · verifying">
      <div className="flex items-center gap-3">
        <EvalLevelMeter level={preview.level} />
        <span className="text-base font-semibold tabular-nums">
          Level {preview.level} ·{" "}
          {ASSESSMENT_EVAL_LEVEL_LABELS[preview.level - 1]}
        </span>
      </div>
      <p className="text-sm text-pretty">{preview.summary}</p>
      <ul className="flex flex-col gap-2">
        {preview.dimensions.map((dimension) => (
          <li key={dimension.key} className="flex items-center gap-2">
            <span className="text-sm">
              {DIMENSION_LABELS.get(dimension.key) ?? dimension.key}
            </span>
            <span className="ml-auto flex items-center gap-2">
              <EvalLevelMeter
                level={dimension.level}
                size={EvalLevelMeterSize.Compact}
              />
              <span className="text-muted-foreground text-xs tabular-nums">
                {dimension.level}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs text-pretty">
        The reviewer&apos;s answer passed its citation check. It becomes the
        result once the server re-verifies every citation.
      </p>
    </AssessmentDetailBlock>
  );
}

function LiveProgress({ progress }: LiveProgressProps) {
  const metaParts = [
    progress.maxSteps === null
      ? null
      : `Step ${progress.step} of ${progress.maxSteps}`,
    progress.filesOpened === 0
      ? null
      : `${pluralize(progress.filesOpened, "file")} read`,
    formatUsd(progress.costNanoUsd / NANO_USD_PER_USD),
  ].filter((part) => part !== null);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="bg-primary size-2 shrink-0 rounded-full motion-safe:animate-pulse" />
          <p className="min-w-0 text-sm font-medium break-all">
            {describePhase(progress)}
          </p>
        </div>
        <p className="text-muted-foreground text-xs tabular-nums">
          {progress.startedAt === null ? null : (
            <>
              <ElapsedSince startedAt={progress.startedAt} />
              {" · "}
            </>
          )}
          {metaParts.join(" · ")}
        </p>
      </div>
      {progress.activity.length === 0 ? null : (
        <AssessmentDetailBlock title="Activity">
          <ol className="flex flex-col gap-1.5">
            {progress.activity.map((line) => {
              const ActivityIcon = ACTIVITY_ICONS[line.kind];
              return (
                <li key={line.id} className="flex items-start gap-2">
                  <ActivityIcon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 text-xs break-all">
                    {line.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </AssessmentDetailBlock>
      )}
      {progress.preview === null ? null : (
        <PreliminaryResult preview={progress.preview} />
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every string here was written by the server's projection, and none renders as
// markdown: file paths and the summary come from a candidate-controlled repo.
/** A running code review's live progress, for the workspace's managers. */
export function CodeReviewLiveProgress({
  runId,
  fallbackNote,
}: CodeReviewLiveProgressProps) {
  const { progress, isStalled, reconnect } = useCodeReviewProgressFeed({
    runId,
  });

  return (
    <div className="flex flex-col gap-4">
      {progress === null ? (
        <p className="text-muted-foreground text-sm text-pretty">
          {fallbackNote}
        </p>
      ) : (
        <LiveProgress progress={progress} />
      )}
      {isStalled ? (
        <div className="flex items-center gap-3">
          <p className="text-muted-foreground text-xs">
            Live progress stopped updating.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={reconnect}
          >
            Reconnect
          </Button>
        </div>
      ) : null}
    </div>
  );
}
