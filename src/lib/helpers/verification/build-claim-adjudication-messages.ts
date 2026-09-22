import { CLAIM_TYPE_LABELS } from "@/lib/constants/claims";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { DecisionQuestionType, MessageRole } from "@/lib/enums/ai";
import type { CompletionMessage, DecisionRequest } from "@/lib/types/ai";
import type {
  ClaimAdjudicationSource,
  ClaimEvidenceBundle,
  ClaimEvidenceCommitCounts,
  ClaimEvidenceFacts,
  GithubEvidenceCoverage,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Split from the output rules so the decision-model pre-screen is held to the
// same judgement as the adjudicator, without format rules it has no way to obey.
const JUDGEMENT_RULES = [
  "Judge only the evidence in this prompt. No outside knowledge about companies, technologies, ecosystems, or what is typical for a role. If the bundle does not contain it, it does not exist. A judgement that leans on what you already know cannot be shown to anyone, and being shown the rows is the entire point.",
  "unsupported is the honest default, and it is neutral. Most professional engineering sits in private repositories nothing here can see, so absence of evidence is the expected case rather than a suspicious one. unsupported means we could not check this. It costs the candidate nothing.",
  "contradicted requires positive conflicting evidence. Never absence. The bar is evidence that actively fights the claim: sustained activity in the wrong years, or a repository the candidate demonstrably did not author. \"None found\" is unsupported. Reaching for contradicted on silence is the one error in this task with real cost to a real person.",
  "Read a zero as a measured zero, and a limit as a limit. Where the bundle reports excluded, unsynced, truncated, or private data, that is a gap in what was collected, never proof the work did not happen. A capped history is a floor, not a total.",
  "Commit counts for a technology are attributed by the languages a repository is measured in at HEAD, not per commit. No per-file history is available. A repository that changed language mid-period reports its whole history under the current one, so treat these counts as an approximation and lean on dates and repository names where they disagree.",
] as const;

const OUTPUT_RULES = [
  "Confidence measures how strong the evidence is, not how strong the verdict is. unsupported at 0.9 is coherent and common: it says we are confident there was nothing to check against. Emit a number between 0 and 1.",
  "Cite what you used, by the number on its tag. Every repository and commit your reasoning rested on goes in citedRepositoryNumbers or citedCommitNumbers. A corroborated, partially_corroborated, or contradicted verdict that cites nothing is rejected and the claim is left unjudged. An unsupported verdict may cite nothing, because there was nothing to cite.",
  "Two to four sentences of rationale, addressed to a recruiter reading it beside the claim. Name the specific evidence. Do not restate the claim, and do not hedge into prose that could not be wrong.",
] as const;

// Keyed by verdict so the same text is the rubric's guide and the pre-screen's
// criteria. Declaration order is the order the rubric renders them in.
const VERDICT_DESCRIPTIONS: Record<ClaimVerdict, string> = {
  [ClaimVerdict.Corroborated]:
    "the evidence directly and substantially supports the claim, within the period claimed.",
  [ClaimVerdict.PartiallyCorroborated]:
    "the evidence supports part of the claim, supports it weakly, or shows adjacent work that falls short of what was asserted.",
  [ClaimVerdict.Unsupported]:
    "no evidence either way. Neutral, and never a penalty.",
  [ClaimVerdict.Contradicted]:
    "the evidence positively conflicts with the claim.",
  [ClaimVerdict.NotVerifiable]:
    "nothing this bundle contains, and nothing it could ever contain, could settle the claim. Claims like this are normally filtered out before they reach you; if one arrives, this is the verdict. Never unsupported, which would wrongly imply we looked.",
};

const TRIAGE_QUESTION =
  "The state is one claim from a candidate's resume and a fixed bundle of facts about their public GitHub history. Following `rules`, which verdict does that bundle support for the claim?";

const WORKED_EXAMPLES = [
  "Worked examples, in the order they matter:",
  "",
  "- Claim: Go, 2022-2024. Evidence: 1.8 MB of Go across 7 repositories, 412 authored commits inside the period. Verdict: corroborated. Direct, substantial, and in-window.",
  "- Claim: Go, 2022-2024. Evidence: 0 commits in the period; 1,205 Go commits, all before 2020; the period itself is dense with TypeScript. Verdict: contradicted. This is positive conflict — the activity exists, and it is not when the claim says it was.",
  "- Claim: Go, 2022-2024. Evidence: no Go anywhere; 11 public repositories, all TypeScript. Verdict: unsupported. Absence only. Their Go work is plausibly private, and this is not a penalty. Hold onto this row: it is the most common case, and reading silence as doubt would be wrong about a real person.",
  "- Claim: Kubernetes, 2022-2024. Evidence: no repository measured in a Kubernetes-adjacent language; 3 repositories naming Docker or Helm in their topics and descriptions. Verdict: partially_corroborated. An adjacent infrastructure signal that falls short of the claim.",
  "- Claim: reduced p99 latency by 40%. Evidence: whatever is present. Verdict: not_verifiable. No public artifact could ever show an internal latency metric.",
  "- Claim: open-sourced a rate-limiting library. Evidence: public repository acme/ratelimit, 340 stars, the candidate authored 96% of its history. Verdict: corroborated. Directly checkable, and checked.",
] as const;

/**
 * The adjudication contract, held byte-identical across every claim and every
 * candidate so it is versioned, graded, and contested as one artifact.
 */
const CLAIM_ADJUDICATION_RUBRIC = [
  "You decide whether a candidate's public engineering history supports one claim from their resume.",
  "",
  "You are shown a fixed bundle of facts produced by database queries. You cannot run a query, and nothing outside this prompt is available to you. That constraint is deliberate: a recruiter, or a candidate contesting your verdict, will be shown the exact rows you rested it on. A judgement drawn from anything else cannot be shown to either of them.",
  "",
  "Rules:",
  ...[...JUDGEMENT_RULES, ...OUTPUT_RULES].map(
    (rule, index) => `${index + 1}. ${rule}`,
  ),
  "",
  "Verdicts:",
  ...Object.entries(VERDICT_DESCRIPTIONS).map(
    ([verdict, description]) => `- ${verdict} — ${description}`,
  ),
  "",
  WORKED_EXAMPLES.join("\n"),
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render a date as a day, or say plainly that there is none. */
function toDay(iso: string | null): string {
  return iso === null ? "none" : iso.slice(0, 10);
}

// Every line is emitted even at zero. A missing line is ambiguous where a zero
// is a measurement, and the difference decides unsupported against contradicted.
/** Render the commit split, both halves and both exclusion counts. */
function renderCommitCounts(counts: ClaimEvidenceCommitCounts): string {
  return [
    `Authored commits inside the period: ${counts.inRange}`,
    `Authored commits before the period: ${counts.beforeRange}`,
    `Authored commits after the period: ${counts.afterRange}`,
    `Commits discounted as bulk imports or implausible cadence, inside the period: ${counts.excludedInRange}`,
    `Commits discounted outside the period: ${counts.excludedOutOfRange}`,
    `Repositories touched inside the period: ${counts.repositoryCountInRange}`,
    `Months with any activity inside the period: ${counts.activeMonthsInRange}`,
    `First authored commit overall: ${toDay(counts.firstAtIso)}`,
    `Most recent authored commit overall: ${toDay(counts.lastAtIso)}`,
    `First authored commit inside the period: ${toDay(counts.firstInRangeAtIso)}`,
    `Most recent inside the period: ${toDay(counts.lastInRangeAtIso)}`,
  ].join("\n");
}

/** Render what the corpus covers, so a cap is never read as an absence. */
function renderCoverage(coverage: GithubEvidenceCoverage): string {
  return [
    `GitHub connected: ${coverage.hasGithubAccount ? "yes" : "no"}`,
    `Last synced: ${toDay(coverage.lastSyncedAtIso)}`,
    `Repositories known: ${coverage.repositoryCount}`,
    `Repositories usable as evidence (public, not a fork): ${coverage.evidenceRepositoryCount}`,
    `Private repositories, which cannot be read or cited: ${coverage.privateRepositoryCount}`,
    `Forks, excluded as someone else's work: ${coverage.forkRepositoryCount}`,
    `Archived repositories: ${coverage.archivedRepositoryCount}`,
    `Repositories whose commit history was fetched: ${coverage.commitSyncedRepositoryCount}`,
    `Repositories whose commit history was never fetched, so zero commits there means unknown rather than none: ${coverage.commitUnsyncedRepositoryCount}`,
    `Repositories whose history was cut at the ${coverage.perRepositoryCommitLimit}-commit cap, so their counts are floors: ${coverage.commitTruncatedRepositoryCount}`,
    `Repository listing itself truncated: ${coverage.repositoryListTruncated ? "yes" : "no"}`,
    `Commit sync covers at most ${coverage.syncedRepositoryLimit} repositories per candidate.`,
    `Authored commits counted: ${coverage.includedCommitCount}`,
    `Authored commits discounted: ${coverage.excludedCommitCount} (${coverage.excludedBulkImportCommitCount} bulk imports, ${coverage.excludedImplausibleCadenceCommitCount} implausible cadence)`,
    `Earliest commit on record: ${toDay(coverage.earliestCommitAtIso)}`,
    `Latest commit on record: ${toDay(coverage.latestCommitAtIso)}`,
  ].join("\n");
}

/** Render the facts particular to this claim's type. */
function renderFacts(facts: ClaimEvidenceFacts): string {
  switch (facts.claimType) {
    case ClaimType.Technology:
      return [
        `GitHub language names matched to this subject: ${facts.matchedLanguageNames.join(", ") || "none"}`,
        `Bytes measured in those languages: ${facts.languageByteCount}`,
        `Repositories measured in this language: ${facts.languageRepositoryCount}`,
        `Repositories where it is the primary language: ${facts.primaryLanguageRepositoryCount}`,
        `Repositories naming the subject in prose but not measured in it: ${facts.textualMentionRepositoryNumbers.join(", ") || "none"}`,
        "",
        renderCommitCounts(facts.commits),
      ].join("\n");
    case ClaimType.Ownership:
      return [
        `Repositories whose name or description matches the subject: ${facts.matchedRepositoryNumbers.join(", ") || "none"}`,
        `Of those, owned by the candidate: ${facts.ownedRepositoryCount}`,
        `Of those, only contributed to: ${facts.contributedRepositoryCount}`,
        `Highest star count among them: ${facts.maxStargazerCount}`,
        `Matched repositories the candidate authored almost entirely: ${facts.soloAuthoredRepositoryCount}`,
        `Matched repositories the candidate authored most of: ${facts.majorityAuthoredRepositoryCount}`,
        ...facts.authorshipShares.map(
          (share) =>
            `Repository ${share.repositoryNumber}: ${share.candidateCommitCount} of ${share.totalCommitCount} default-branch commits (${Math.round(share.share * 100)}%)${share.isReliable ? "" : " — unreliable, the history is capped or the total is unknown"}`,
        ),
        "",
        renderCommitCounts(facts.commits),
      ].join("\n");
    case ClaimType.Domain:
      return [
        `Terms this claim was decomposed into: ${facts.terms.join(", ") || "none"}`,
        `Repositories matching any term: ${facts.matchedRepositoryNumbers.join(", ") || "none"}`,
        `Where the matches were found: ${facts.matchedFields.join(", ") || "nowhere"}`,
        `Repositories matching no term at all: ${facts.unmatchedRepositoryCount}`,
        `Commit messages naming any term: ${facts.matchedCommitCount}`,
        `Commit message scan hit its cap, so the count is a floor: ${facts.isCommitMessageScanTruncated ? "yes" : "no"}`,
        ...facts.termFrequencies.map(
          (frequency) =>
            `Term "${frequency.term}": ${frequency.commitCount} commits across ${frequency.repositoryCount} repositories, ${toDay(frequency.firstAtIso)} to ${toDay(frequency.lastAtIso)}`,
        ),
        "",
        renderCommitCounts(facts.commits),
      ].join("\n");
    case ClaimType.RoleSeniority:
      return [
        `Repositories owned by the candidate and touched in the period: ${facts.ownedRepositoryCountInRange}`,
        `Repositories owned by others and touched in the period: ${facts.externalRepositoryCountInRange}`,
        `Other owners worked with: ${facts.externalOwnerLogins.join(", ") || "none"}`,
        `Languages used in the period: ${facts.distinctLanguagesInRange.join(", ") || "none"}`,
        `Median commits per active month: ${facts.medianCommitsPerActiveMonth}`,
        `Monthly activity (most recent first): ${facts.monthlyActivity.map((month) => `${month.monthKey}=${month.commitCount}`).join(" ") || "none"}`,
        "",
        renderCommitCounts(facts.commits),
      ].join("\n");
  }
}

/** Render the numbered rows the verdict is allowed to cite. */
function renderCitables(evidence: ClaimEvidenceBundle): string {
  if (evidence.repositories.length === 0) {
    return "<repositories>none</repositories>";
  }

  const repositories = evidence.repositories
    .map((repository) =>
      [
        `<repository number="${repository.number}" name="${repository.nameWithOwner}" role="${repository.isOwnedByCandidate ? "owner" : "contributor"}">`,
        `  Description: ${repository.description ?? "none"}`,
        `  Topics: ${repository.topics.join(", ") || "none"}`,
        `  Primary language: ${repository.primaryLanguage ?? "none"}. Stars: ${repository.stargazerCount}. Archived: ${repository.isArchived ? "yes" : "no"}.`,
        `  Authored commits: ${repository.candidateCommitCount} of ${repository.totalCommitCount} on the default branch. Inside the period: ${repository.commitsInRange}. Outside: ${repository.commitsOutOfRange}.`,
        `  History fetched: ${repository.isCommitHistorySynced ? "yes" : "no"}. History capped: ${repository.isCommitHistoryTruncated ? "yes" : "no"}.`,
        "</repository>",
      ].join("\n"),
    )
    .join("\n");

  const commits = evidence.commits
    .map(
      (commit) =>
        `<commit number="${commit.number}" repository="${commit.repositoryNumber}" authored="${commit.authoredAtIso.slice(0, 10)}" in-period="${commit.isInRange}">\n  ${commit.message}\n</commit>`,
    )
    .join("\n");

  return [
    repositories,
    evidence.omittedRepositoryCount > 0
      ? `${evidence.omittedRepositoryCount} further matching repositories were not shown.`
      : "No matching repositories were withheld.",
    commits || "<commits>none</commits>",
  ].join("\n\n");
}

/** Render one claim and everything gathered for it, the candidate-specific half. */
function renderClaimBundle(source: ClaimAdjudicationSource): string {
  const { claim, evidence } = source;
  const period = evidence.window.isUnbounded
    ? "not stated, so the whole history counts as in-period"
    : `${toDay(evidence.window.fromIso)} to ${toDay(evidence.window.untilIso)}${evidence.window.isOpenEnded ? " (ongoing)" : ""}`;

  return [
    `Claim (${CLAIM_TYPE_LABELS[claim.claimType].toLowerCase()}): "${claim.statement}"`,
    `Subject: ${claim.subject}`,
    `Period asserted: ${period}`,
    "",
    "<coverage>",
    renderCoverage(evidence.coverage),
    "</coverage>",
    "",
    "<facts>",
    renderFacts(evidence.facts),
    "</facts>",
    "",
    renderCitables(evidence),
  ].join("\n");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the two-turn adjudication prompt for one claim. The rubric is a stable
 * system turn carrying no candidate data, which is what lets it cache.
 */
export function buildClaimAdjudicationMessages(
  source: ClaimAdjudicationSource,
): CompletionMessage[] {
  return [
    { role: MessageRole.System, content: CLAIM_ADJUDICATION_RUBRIC },
    { role: MessageRole.User, content: renderClaimBundle(source) },
  ];
}

/**
 * Build the pre-screen's question for one claim: the adjudicator's own bundle as
 * state, and its judgement rules and verdict guide as the choice.
 */
export function buildClaimTriageRequest(
  source: ClaimAdjudicationSource,
): DecisionRequest {
  return {
    state: renderClaimBundle(source),
    question: {
      type: DecisionQuestionType.Choice,
      instructions: { rules: JUDGEMENT_RULES, question: TRIAGE_QUESTION },
      criteria: VERDICT_DESCRIPTIONS,
    },
  };
}
