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

/** Adjudicated relationship between a claim and the evidence gathered for it. */
export enum ClaimVerdict {
  /** Evidence directly and substantially supports the claim. */
  Corroborated = "corroborated",
  /** Evidence supports part of the claim, or supports it weakly. */
  PartiallyCorroborated = "partially_corroborated",
  /** No evidence either way. Neutral — never a penalty. */
  Unsupported = "unsupported",
  /** Evidence positively conflicts with the claim. */
  Contradicted = "contradicted",
  /** No available source could settle this claim. Excluded from scoring. */
  NotVerifiable = "not_verifiable",
}

/** Where a domain or ownership term was found, so a match can be audited. */
export enum ClaimEvidenceMatchField {
  RepositoryName = "repository_name",
  RepositoryDescription = "repository_description",
  RepositoryTopic = "repository_topic",
  CommitMessage = "commit_message",
}
