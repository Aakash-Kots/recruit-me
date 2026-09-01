// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What kind of assertion a claim makes. */
export enum ClaimType {
  Technology = "technology",
  RoleSeniority = "role_seniority",
  Ownership = "ownership",
  Scale = "scale",
  Outcome = "outcome",
  Domain = "domain",
}

/** Whether available evidence sources could ever settle this claim. */
export enum ClaimVerifiability {
  /** Evidence could plausibly settle it: language use, repo ownership, activity. */
  Verifiable = "verifiable",
  /** Evidence can support but never confirm: seniority, domain expertise. */
  PartiallyVerifiable = "partially_verifiable",
  /** No available source speaks to it: team size, revenue, latency, promotions. */
  NotVerifiable = "not_verifiable",
}
