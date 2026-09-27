import { ClaimVerdict } from "@/lib/enums/claims";
import type { ExampleProfile, ExampleSearch } from "@/lib/types/example-cards";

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

/** The made-up search shown wherever recruit-me previews what a workspace does. */
export const EXAMPLE_SEARCH: ExampleSearch = {
  query: "go engineers who built rate limiters, 5+ yrs",
  results: [
    {
      name: "Jonas Berg",
      topClaim: {
        claim: "Built a production rate limiter",
        verdict: ClaimVerdict.Corroborated,
      },
      score: "0.91",
    },
    {
      name: "Maya Okafor",
      topClaim: {
        claim: "Built a Postgres job queue",
        verdict: ClaimVerdict.Corroborated,
      },
      score: "0.87",
    },
  ],
  assessmentSegments: [
    { statusLabel: "Invited", candidateCount: 4 },
    { statusLabel: "Accepted", candidateCount: 2 },
    { statusLabel: "In progress", candidateCount: 3 },
    { statusLabel: "Awaiting review", candidateCount: 4 },
    { statusLabel: "Completed", candidateCount: 1 },
  ],
  assessmentSummary: "14 candidates · 4 awaiting review · 1 completed",
};

/** Section labels down the left of both example cards. */
export const EXAMPLE_CARD_SECTION_LABELS = {
  github: "GitHub",
  resume: "Resume",
  verified: "Verified",
  assessments: "Assessments",
} as const;

/** The accessible name of the example profile card's contribution strip. */
export const EXAMPLE_CONTRIBUTION_GRAPH_LABEL = "Example contribution graph";

/** The accessible name of the example search card's role bar. */
export const EXAMPLE_ASSESSMENT_BAR_LABEL = "Example role, candidates per assessment status";
