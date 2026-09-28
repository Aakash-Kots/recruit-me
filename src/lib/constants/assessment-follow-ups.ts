import { AssessmentFollowUpDisclosureVersion } from "@/lib/enums/assessment-follow-ups";
import type { AssessmentVisibilityDisclosure } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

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
