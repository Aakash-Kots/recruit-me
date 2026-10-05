import { StatusTone } from "@/lib/enums/status";
import {
  CriterionVerdict,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Most success criteria one assessment can carry. */
export const SUCCESS_CRITERIA_MAX = 8;

/** Longest a single success criterion's text can be. */
export const SUCCESS_CRITERION_TEXT_MAX_CHARS = 240;

/** Priorities in the order the authoring control and the Outcomes sheet list them. */
export const SUCCESS_CRITERION_PRIORITIES: readonly SuccessCriterionPriority[] =
  [
    SuccessCriterionPriority.Must,
    SuccessCriterionPriority.Should,
    SuccessCriterionPriority.Nice,
  ];

/** What each priority reads as to the company. */
export const SUCCESS_CRITERION_PRIORITY_LABELS: Readonly<
  Record<SuccessCriterionPriority, string>
> = {
  [SuccessCriterionPriority.Must]: "Must",
  [SuccessCriterionPriority.Should]: "Should",
  [SuccessCriterionPriority.Nice]: "Nice to have",
};

/** What each verdict reads as on the Outcomes sheet. */
export const CRITERION_VERDICT_LABELS: Readonly<
  Record<CriterionVerdict, string>
> = {
  [CriterionVerdict.Met]: "Met",
  [CriterionVerdict.PartlyMet]: "Partly met",
  [CriterionVerdict.Missed]: "Missed",
  [CriterionVerdict.NotApplicable]: "Not applicable",
  [CriterionVerdict.Unverified]: "Unverified",
};

/** The colour each verdict's pill renders in. */
export const CRITERION_VERDICT_TONES: Readonly<
  Record<CriterionVerdict, StatusTone>
> = {
  [CriterionVerdict.Met]: StatusTone.Green,
  [CriterionVerdict.PartlyMet]: StatusTone.Amber,
  [CriterionVerdict.Missed]: StatusTone.Red,
  [CriterionVerdict.NotApplicable]: StatusTone.Gray,
  [CriterionVerdict.Unverified]: StatusTone.Gray,
};

/** Prefix of the short ids pinned criteria get, so the first is `C1`. */
export const SUCCESS_CRITERION_ID_PREFIX = "C";

/** Most citations the reviewer may give one criterion. */
export const CRITERION_ANSWER_CITATIONS_MAX = 4;
