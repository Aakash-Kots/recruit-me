import {
  AssessmentFollowUpDisclosureVersion,
  AssessmentFollowUpStatus,
} from "@/lib/enums/assessment-follow-ups";
import type { AssessmentVisibilityDisclosure } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Follow-up statuses a candidate may still answer in. */
export const OPEN_FOLLOW_UP_STATUSES: readonly AssessmentFollowUpStatus[] = [
  AssessmentFollowUpStatus.Pending,
  AssessmentFollowUpStatus.InProgress,
];

/** Follow-up statuses nothing moves out of. */
export const CLOSED_FOLLOW_UP_STATUSES: readonly AssessmentFollowUpStatus[] = [
  AssessmentFollowUpStatus.Completed,
  AssessmentFollowUpStatus.Expired,
];

/** Attempts each step of the follow-up close workflow makes before it gives up. */
export const ASSESSMENT_FOLLOW_UP_CLOSE_RETRIES = 3;

/** The content type a follow-up's saved edits are stored under. */
export const FOLLOW_UP_FINAL_DIFF_CONTENT_TYPE = "text/x-diff";

// Every sheet on the answer board rides in the page payload, so a patch near the
// byte cap is cut to this many lines; the per-file counts stay exact.
/** Diff lines the company follow-up sheet renders before the rest are counted as hidden. */
export const FOLLOW_UP_DIFF_MAX_RENDERED_LINES = 2000;

// The close workflow saves the edits after the follow-up closes, with retries;
// past this a key still missing reads as lost rather than on its way.
/** Minutes after a follow-up closes during which its edits read as still being saved. */
export const FOLLOW_UP_EDITS_CAPTURE_GRACE_MINUTES = 15;

// A take gets twice the time its questions suggest before it is closed unfinished.
/** How many times the suggested answer time a follow-up take may run. */
export const ASSESSMENT_FOLLOW_UP_TAKE_LIMIT_MULTIPLIER = 2;

// High because a job that gives up leaves the follow-up open past its due date,
// and every attempt re-reads the row before acting.
/** Attempts the follow-up window job makes before it fails. */
export const ASSESSMENT_FOLLOW_UP_JOB_RETRIES = 20;

// Shown beside the environment disclosure on an attempt with a follow-up, and
// stamped separately. A change of policy is a new entry, never an edit.
/** Every version of the follow-up disclosure, oldest first. */
export const ASSESSMENT_FOLLOW_UP_DISCLOSURES: readonly AssessmentVisibilityDisclosure[] =
  [
    {
      version: AssessmentFollowUpDisclosureVersion.V1,
      seen: [
        "after you submit, a recorded follow-up: your answers to the company's questions, spoken aloud in one continuous take",
        "your camera and microphone, and the browser tab with the follow-up workbench, from when you begin until you finish",
        "anything else on screen if you share your whole screen instead of the tab",
        "the edits you make to your submitted code while answering, which are never pushed",
        "when you began and how long you spent on each question",
      ],
      notSeen: [
        "anything at all unless you choose to begin the follow-up before it is due",
        "your camera, microphone or screen before you begin or after you finish",
        "an AI agent's help: the follow-up workbench has none",
      ],
    },
  ];

/** The follow-up disclosure version a candidate accepting today is shown. */
export const ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION =
  AssessmentFollowUpDisclosureVersion.V1;
