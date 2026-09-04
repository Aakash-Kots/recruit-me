import { ResumeSuggestionSeverity } from "@/lib/enums/resume-revision";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Accepts "YYYY", "YYYY-MM", or "YYYY-MM-DD" — the shape toResumeDate reads. */
export const RESUME_REVISION_DATE_PATTERN =
  /^\d{4}(?:-\d{2})?(?:-\d{2})?$/;

/** Experience entries one revision draft may hold. */
export const RESUME_REVISION_MAX_EXPERIENCES = 30;

/** Skill entries one revision draft may hold. */
export const RESUME_REVISION_MAX_SKILLS = 60;

/** Education entries one revision draft may hold. */
export const RESUME_REVISION_MAX_EDUCATION = 10;

/** Ceiling for single-line draft fields: names, titles, credentials. */
export const RESUME_REVISION_MAX_FIELD_CHARACTERS = 200;

/** Ceiling for an experience description, the only long-form draft field. */
export const RESUME_REVISION_MAX_DESCRIPTION_CHARACTERS = 5_000;

/** Analyses one candidate may run per window; each is a paid model call. */
export const RESUME_ANALYSIS_RATE_LIMIT = 5;

/** Window the analysis rate limit is measured over, in seconds. */
export const RESUME_ANALYSIS_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/** Applies one candidate may run per window; each re-runs paid extraction. */
export const RESUME_REVISION_APPLY_RATE_LIMIT = 3;

/** Window the apply rate limit is measured over, in seconds. */
export const RESUME_REVISION_APPLY_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/** Tighter than the client ceiling: the candidate is watching this call run. */
export const RESUME_ANALYSIS_TIMEOUT_MS = 90_000;

/** Filename stored on a resume synthesized from an applied revision draft. */
export const RESUME_REVISION_PDF_FILENAME = "revised-resume.pdf";

/** How long one sweep of the analyse overlay's scanning beam takes, in seconds. */
export const RESUME_REVISION_BEAM_DURATION_SECONDS = 2.4;

/** How long a phase-to-phase crossfade in the revise flow runs, in seconds. */
export const RESUME_REVISION_PHASE_TRANSITION_SECONDS = 0.28;

/** Display copy for each suggestion severity. */
export const RESUME_SUGGESTION_SEVERITY_LABELS: Record<
  ResumeSuggestionSeverity,
  string
> = {
  [ResumeSuggestionSeverity.High]: "High impact",
  [ResumeSuggestionSeverity.Medium]: "Worth fixing",
  [ResumeSuggestionSeverity.Low]: "Polish",
};
