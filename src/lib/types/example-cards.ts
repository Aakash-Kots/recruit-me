import type { ClaimVerdict } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One checked resume claim on an example card. */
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

/** One ranked candidate on the example search card. */
export type ExampleSearchResult = {
  name: string;
  topClaim: ExampleClaim;
  score: string;
};

/** One stage's share of the example search card's pipeline bar. */
export type ExamplePipelineSegment = {
  stageName: string;
  leadCount: number;
};

/** The made-up search the example search card shows. */
export type ExampleSearch = {
  query: string;
  results: readonly ExampleSearchResult[];
  pipelineSegments: readonly ExamplePipelineSegment[];
  pipelineSummary: string;
};
