import { ClaimVerdict } from "@/lib/enums/claims";
import type { ExampleProfile } from "@/lib/types/example-cards";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The made-up candidate shown wherever recruit-me previews what a profile becomes. */
export const EXAMPLE_PROFILE: ExampleProfile = {
  name: "Priya Raman",
  handleAndLocation: "praman · Bengaluru",
  repositoryNames: ["token-bucket-go", "pgqueue"],
  resumeRole: "Senior Engineer, Razorpay · 2021–now",
  resumeSummary: "4 roles · 12 skills parsed",
  claims: [
    { claim: "Built a Postgres job queue", verdict: ClaimVerdict.Corroborated },
    { claim: "6 years of Go", verdict: ClaimVerdict.Corroborated },
  ],
  contributionAnchorDate: "2026-06-30",
  contributionSeed: 7,
  contributionWeekCount: 20,
};

/** Section labels down the left of the example profile card. */
export const EXAMPLE_CARD_SECTION_LABELS = {
  github: "GitHub",
  resume: "Resume",
  verified: "Verified",
} as const;

/** The accessible name of the example profile card's contribution strip. */
export const EXAMPLE_CONTRIBUTION_GRAPH_LABEL = "Example contribution graph";
