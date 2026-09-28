import type { ClaimVerdict } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One checked resume claim on the example profile card. */
export type ExampleClaim = {
  claim: string;
  verdict: ClaimVerdict;
};

/** The made-up candidate the example profile card shows. */
export type ExampleProfile = {
  name: string;
  handleAndLocation: string;
  repositoryNames: readonly string[];
  resumeRole: string;
  resumeSummary: string;
  claims: readonly ExampleClaim[];
  /** Fixed, so the example graph never changes between renders or days. */
  contributionAnchorDate: string;
  contributionSeed: number;
  contributionWeekCount: number;
};
