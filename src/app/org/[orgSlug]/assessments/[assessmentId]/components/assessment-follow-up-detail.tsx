"use client";

import { ArrowRight, VideoCameraSlash } from "@phosphor-icons/react";
import { type ReactNode, useCallback } from "react";
import { signAssessmentRecordingSegmentUrls } from "@/app/org/[orgSlug]/actions";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { AssessmentFollowUpEdits } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-edits";
import { useRecordingSeek } from "@/hooks/use-recording-seek";
import { FollowUpQuestionState } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentRecordingKind,
  RecordingPlayerMode,
} from "@/lib/enums/assessment-recordings";
import { cn } from "@/lib/helpers/common/cn";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type {
  FollowUpChapter,
  FollowUpReview,
  ReachedFollowUpChapter,
} from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentRecordingPlayback,
  RecordingMarker,
} from "@/lib/types/assessment-recordings";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { RecordingPlayer } from "@/shared-components/recording-player";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFollowUpDetailProps = {
  organizationId: string;
  assessmentId: string;
  playback: AssessmentRecordingPlayback;
  review: FollowUpReview;
  markers: readonly RecordingMarker[];
};

type ChapterListProps = {
  chapters: readonly FollowUpChapter[];
  /** Null when there is no footage to jump into. */
  onJumpToChapter: ((chapter: ReachedFollowUpChapter) => void) | null;
};

type SeekableChapterListProps = {
  chapters: readonly FollowUpChapter[];
};

type ChapterRowProps = {
  chapter: FollowUpChapter;
  onJump: (() => void) | null;
};

type FollowUpReviewBlocksProps = {
  review: FollowUpReview;
  /** The chapter list, seekable when a player wraps it. */
  chapterList: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// An unreached question is still listed, prompt and all, so the reviewer sees
// what the candidate never got to.
function ChapterRow({ chapter, onJump }: ChapterRowProps) {
  const isReached = chapter.state === FollowUpQuestionState.Reached;

  return (
    <ListBoxRow>
      <span className="text-muted-foreground w-6 shrink-0 self-start text-sm tabular-nums">
        Q{chapter.position}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p
          className={cn(
            "text-sm text-pretty whitespace-pre-wrap",
            !isReached && "text-muted-foreground",
          )}
        >
          {chapter.prompt}
        </p>
        <span className="text-muted-foreground text-xs tabular-nums">
          {isReached
            ? `${formatDurationMs(chapter.durationMs)} of about ${chapter.suggestedMinutes} min suggested`
            : "Not reached"}
        </span>
      </div>
      {onJump === null ? null : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onJump}
          className="cursor-pointer"
        >
          Jump
          <ArrowRight aria-hidden />
        </Button>
      )}
    </ListBoxRow>
  );
}

function ChapterList({ chapters, onJumpToChapter }: ChapterListProps) {
  return (
    <ListBox>
      <ListBoxRows>
        {chapters.map((chapter) => (
          <ChapterRow
            key={chapter.questionId}
            chapter={chapter}
            onJump={
              onJumpToChapter === null ||
              chapter.state !== FollowUpQuestionState.Reached
                ? null
                : () => onJumpToChapter(chapter)
            }
          />
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

function SeekableChapterList({ chapters }: SeekableChapterListProps) {
  const seekTo = useRecordingSeek();

  return (
    <ChapterList
      chapters={chapters}
      onJumpToChapter={(chapter) => seekTo(chapter.startedAt.getTime())}
    />
  );
}

function FollowUpReviewBlocks({ review, chapterList }: FollowUpReviewBlocksProps) {
  return (
    <div className="mt-4 flex flex-col gap-7">
      <AssessmentDetailBlock title="Questions">{chapterList}</AssessmentDetailBlock>
      <AssessmentDetailBlock title="Edits">
        <AssessmentFollowUpEdits edits={review.edits} />
      </AssessmentDetailBlock>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// With no screen footage (never uploaded, or deleted under retention) there is
// nothing to replay, so the sheet keeps the questions and edits without a player.
/** The follow-up sheet: the replay with the camera beside it, each question to jump to, and the edits. */
export function AssessmentFollowUpDetail({
  organizationId,
  assessmentId,
  playback,
  review,
  markers,
}: AssessmentFollowUpDetailProps) {
  const signSegmentUrls = useCallback(
    () =>
      signAssessmentRecordingSegmentUrls({
        organizationId,
        assessmentId,
        kind: AssessmentRecordingKind.FollowUp,
      }),
    [organizationId, assessmentId],
  );

  if (playback.screenSegments.length === 0) {
    return (
      <div className="flex flex-col">
        <Alert>
          <VideoCameraSlash />
          <AlertDescription>
            No footage is available for this follow-up. Its questions and edits
            are still on record.
          </AlertDescription>
        </Alert>
        <FollowUpReviewBlocks
          review={review}
          chapterList={
            <ChapterList chapters={review.chapters} onJumpToChapter={null} />
          }
        />
      </div>
    );
  }

  return (
    <RecordingPlayer
      playback={playback}
      mode={
        playback.cameraSegments.length > 0
          ? RecordingPlayerMode.ScreenWithCamera
          : RecordingPlayerMode.Screen
      }
      markers={markers}
      signSegmentUrls={signSegmentUrls}
    >
      <FollowUpReviewBlocks
        review={review}
        chapterList={<SeekableChapterList chapters={review.chapters} />}
      />
    </RecordingPlayer>
  );
}
