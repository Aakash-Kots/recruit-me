import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { AssessmentCollectionReason } from "@/lib/enums/assessments";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedSubmissionReceiptProps = {
  collectionReason: AssessmentCollectionReason;
  submittedAt: Date;
  /** Null only if the collect path recorded no head, which drops the commit from the sentence. */
  submissionHeadSha: string | null;
  repositoryHtmlUrl: string | null;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The whole screen once a timed assessment is collected: the work is out of the
// candidate's hands, so there is nothing left to act on or watch.
/** One sentence confirming a timed assessment's submission, with its commit and time. */
export function TimedSubmissionReceipt({
  collectionReason,
  submittedAt,
  submissionHeadSha,
  repositoryHtmlUrl,
  displayTimeZone,
}: TimedSubmissionReceiptProps) {
  const receivedAt = formatTimeOfDay({
    value: submittedAt,
    timeZone: displayTimeZone,
  });
  const shortSha = submissionHeadSha?.slice(0, SHORT_SHA_LENGTH) ?? null;

  return (
    <p className="text-sm text-pretty">
      {collectionReason === AssessmentCollectionReason.TimeExpired
        ? "Time's up. "
        : null}
      Your submission was received (
      {shortSha === null ? null : (
        <>
          commit{" "}
          {repositoryHtmlUrl === null ? (
            <span className="font-mono">{shortSha}</span>
          ) : (
            <a
              href={`${repositoryHtmlUrl}/commit/${submissionHeadSha}`}
              target="_blank"
              rel="noreferrer"
              className="cursor-pointer font-mono underline underline-offset-4"
            >
              {shortSha}
            </a>
          )}
          ,{" "}
        </>
      )}
      {receivedAt}).
    </p>
  );
}
