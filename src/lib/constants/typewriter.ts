import { AuthAudience } from "@/lib/enums/auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Milliseconds between characters while a typewriter line types. */
export const TYPEWRITER_TYPING_DELAY_MS = 34;

/** Milliseconds between characters while a typewriter line erases. */
export const TYPEWRITER_ERASING_DELAY_MS = 16;

/** Milliseconds a fully typed line stays on screen before it erases. */
export const TYPEWRITER_HOLD_MS = 2600;

/** The lines the sign-in page cycles through under its heading. */
export const SIGN_IN_TYPEWRITER_LINES: readonly string[] = [
  "a profile built from what you actually shipped.",
  "hire from commits, not keywords.",
  "every claim checked against the code behind it.",
  "assessments in a real repo, reviewed like a pull request.",
];

/** The lines sign-up cycles through under its heading, for the side the visitor chose. */
export const AUDIENCE_TYPEWRITER_LINES: Record<
  AuthAudience,
  readonly string[]
> = {
  [AuthAudience.Candidate]: [
    "a profile built from what you actually shipped.",
    "let your commits make the case.",
    "show the work behind every line of your resume.",
    "one assessment, reviewed like a real pull request.",
  ],
  [AuthAudience.Company]: [
    "hire from commits, not keywords.",
    "every claim checked against the code behind it.",
    "see how candidates work, not how they interview.",
    "assessments in a real repo, reviewed like a pull request.",
  ],
};
