"use client";

import { Check } from "@phosphor-icons/react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import Link from "next/link";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import {
  AssessmentCollectionReason,
  AssessmentKind,
} from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { Rise } from "@/shared-components/rise";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubmissionReceiptProps = {
  kind: AssessmentKind;
  workspaceName: string;
  briefTitle: string;
  /** Null only for a submission collected before reasons were recorded, which reads as a Submit. */
  collectionReason: AssessmentCollectionReason | null;
  submittedAt: Date;
  /** Null only if the collect path recorded no head, which drops the commit from the meta line. */
  submissionHeadSha: string | null;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BADGE_TRANSITION: Transition = {
  type: "spring",
  bounce: 0.4,
  duration: 0.6,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The same check the submission scene delivers, so the swap from scene to page reads as one moment.
function SuccessBadge() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden
      className="relative flex size-16 items-center justify-center"
    >
      {prefersReducedMotion ? null : (
        <motion.span
          className="bg-primary/25 absolute inset-0 rounded-full"
          initial={{ scale: 0.8, opacity: 0.8 }}
          animate={{ scale: 1.9, opacity: 0 }}
          transition={{ duration: 1, ease: "easeOut", delay: 0.15 }}
        />
      )}
      <motion.span
        className="bg-primary text-primary-foreground relative flex size-14 items-center justify-center rounded-full shadow-sm"
        initial={prefersReducedMotion ? false : { scale: 0.3, rotate: -45 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={BADGE_TRANSITION}
      >
        <Check weight="bold" className="size-7" />
      </motion.span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The whole of a submitted attempt's screen: the work is out of the candidate's
// hands, so it confirms that, notes what was sent, and offers one way back.
/** The animated confirmation a candidate lands on once their assessment is submitted or collected. */
export function SubmissionReceipt({
  kind,
  workspaceName,
  briefTitle,
  collectionReason,
  submittedAt,
  submissionHeadSha,
  displayTimeZone,
}: SubmissionReceiptProps) {
  const isTimeExpired =
    collectionReason === AssessmentCollectionReason.TimeExpired;
  const isSimulation = kind === AssessmentKind.Simulation;
  const receivedAt = formatDateTime({
    value: submittedAt,
    timeZone: displayTimeZone,
  });

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 py-12 text-center">
      <SuccessBadge />
      <Rise at={0.2} className="flex max-w-md flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          {isSimulation
            ? isTimeExpired
              ? "Time's up. You're all done"
              : "Simulation finished"
            : isTimeExpired
              ? "Time's up. Your work is in"
              : "Assessment submitted"}
        </h1>
        <p className="text-muted-foreground text-pretty">
          {isSimulation
            ? `${workspaceName} will review the recording and transcript of your call on `
            : `${workspaceName} has your work on `}
          <span className="text-foreground font-medium">{briefTitle}</span>.
          There&apos;s nothing more to do.
        </p>
      </Rise>
      <Rise at={0.35}>
        <p className="text-muted-foreground text-xs">
          Received {receivedAt}
          {submissionHeadSha === null ? null : (
            <>
              {" · "}
              <span className="font-mono">
                {submissionHeadSha.slice(0, SHORT_SHA_LENGTH)}
              </span>
            </>
          )}
        </p>
      </Rise>
      <Rise at={0.45}>
        <PrimaryCtaButton asChild size="lg" className="cursor-pointer">
          <Link href={AppRoute.Assessments}>Back to assessments</Link>
        </PrimaryCtaButton>
      </Rise>
    </div>
  );
}
