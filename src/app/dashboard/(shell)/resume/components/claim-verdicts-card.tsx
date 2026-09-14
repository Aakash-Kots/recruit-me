import { ArrowsClockwise, ShieldCheck } from "@phosphor-icons/react/ssr";
import {
  CLAIM_TYPE_LABELS,
  CLAIM_VERDICT_LABELS,
  CLAIM_VERDICT_TONES,
} from "@/lib/constants/claims";
import { GITHUB_BASE_URL } from "@/lib/constants/github";
import { ClaimVerdict } from "@/lib/enums/claims";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { ClaimVerdictItem, ClaimVerdictsView } from "@/lib/types/claims";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimVerdictsCardProps = {
  verdicts: ClaimVerdictsView | null;
  /** True while extraction is still running, so kept verdicts read as current. */
  isRecheckingClaims: boolean;
};

type VerificationIntroProps = {
  isRecheckingClaims: boolean;
};

type VerificationSummaryProps = {
  verdicts: ClaimVerdictsView;
};

type ClaimVerdictListProps = {
  verdicts: ClaimVerdictsView;
};

type ClaimVerdictRowProps = {
  item: ClaimVerdictItem;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUMMARY_VERDICTS: readonly ClaimVerdict[] = [
  ClaimVerdict.Corroborated,
  ClaimVerdict.PartiallyCorroborated,
  ClaimVerdict.Unsupported,
  ClaimVerdict.Contradicted,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function VerificationIntro({ isRecheckingClaims }: VerificationIntroProps) {
  return (
    <div className="border-border flex flex-col gap-3 border-b px-4 py-3">
      {/* The verdicts you kept stay on screen throughout: only the claims that
          changed are being re-checked, so nothing here is stale. */}
      {isRecheckingClaims ? (
        <AlertBanner tone={StatusTone.Gray} icon={ArrowsClockwise}>
          We&rsquo;re checking the claims from your latest resume. New verdicts
          appear as they&rsquo;re ready.
        </AlertBanner>
      ) : null}
      <p className="text-muted-foreground text-sm">
        Each claim from your resume is checked against your public GitHub
        history, and every verdict shows the repositories it rested on.
      </p>
    </div>
  );
}

// `unsupported` is deliberately gray, not a warning: it is the most common verdict,
// and styling silence as a problem would count private work against the candidate.
function VerificationSummary({ verdicts }: VerificationSummaryProps) {
  return (
    <div className="border-border flex flex-col gap-2.5 border-b px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        {SUMMARY_VERDICTS.map((verdict) => (
          <StatusLabel
            key={verdict}
            tone={CLAIM_VERDICT_TONES[verdict]}
            label={`${CLAIM_VERDICT_LABELS[verdict]} ${verdicts.verdictCounts[verdict]}`}
          />
        ))}
        {verdicts.pendingCount > 0 ? (
          <span className="text-muted-foreground text-xs">
            {verdicts.pendingCount} still queued
          </span>
        ) : null}
        {verdicts.notVerifiableCount > 0 ? (
          <span className="text-muted-foreground text-xs">
            {verdicts.notVerifiableCount} nothing public could check
          </span>
        ) : null}
      </div>

      {verdicts.verdictCounts[ClaimVerdict.Unsupported] > 0 ? (
        <p className="text-muted-foreground text-sm">
          &ldquo;Couldn&rsquo;t check&rdquo; means we found nothing either way —
          most professional work lives in private repositories. It is not
          counted against you.
        </p>
      ) : null}
    </div>
  );
}

function ClaimVerdictRow({ item }: ClaimVerdictRowProps) {
  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusLabel
            tone={CLAIM_VERDICT_TONES[item.verdict]}
            label={CLAIM_VERDICT_LABELS[item.verdict]}
          />
          <span className="text-muted-foreground text-xs">
            {CLAIM_TYPE_LABELS[item.claimType]} · {item.subject} ·{" "}
            {Math.round(item.confidence * 100)}% confidence
          </span>
        </div>

        <p className="text-sm font-medium break-words">{item.statement}</p>
        <p className="text-muted-foreground text-sm break-words">{item.rationale}</p>

        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {/* The citation trail is the point of the feature: a verdict a reader
              cannot click through to is a story rather than an audit record. */}
          {item.citedRepositories.map((citation) => (
            <a
              key={citation.githubRepositoryId}
              href={`${GITHUB_BASE_URL}/${citation.nameWithOwner}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm font-mono break-all underline underline-offset-4 outline-none focus-visible:ring-[3px]"
            >
              {citation.nameWithOwner}
            </a>
          ))}
          {item.citedCommitCount > 0 ? (
            <span>{pluralize(item.citedCommitCount, "commit")} cited</span>
          ) : null}
          <span className="ml-auto">
            <LocalDateTime value={item.adjudicatedAt} />
          </span>
        </div>
      </div>
    </ListBoxRow>
  );
}

function ClaimVerdictList({ verdicts }: ClaimVerdictListProps) {
  if (verdicts.items.length === 0) {
    return (
      <EmptyState
        placement={EmptyStatePlacement.InBox}
        icon={ShieldCheck}
        title="No verdicts yet"
        description="Connect GitHub and give the check a few minutes."
      />
    );
  }

  return (
    <ListBoxRows>
      {verdicts.items.map((item) => (
        <ClaimVerdictRow key={item.profileClaimId} item={item} />
      ))}
    </ListBoxRows>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** How far verification has got, and what it concluded about each claim. */
export function ClaimVerdictsCard({
  verdicts,
  isRecheckingClaims,
}: ClaimVerdictsCardProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Claim verification"
        actions={
          verdicts === null ? undefined : (
            <span className="text-muted-foreground text-xs">
              {verdicts.adjudicatedCount} of {verdicts.verifiableClaimCount} checked
            </span>
          )
        }
      />

      <VerificationIntro isRecheckingClaims={isRecheckingClaims} />

      {verdicts === null ? (
        <EmptyState
          placement={EmptyStatePlacement.InBox}
          icon={ShieldCheck}
          title="No claims checked yet"
          description="Your claims are checked once a resume has been parsed."
        />
      ) : (
        <>
          <VerificationSummary verdicts={verdicts} />
          <ClaimVerdictList verdicts={verdicts} />
          {/* Every cap reports what it dropped: a silently shortened list
              reads as the whole picture. */}
          {verdicts.hiddenCount > 0 ? (
            <ListBoxFooter>
              {verdicts.hiddenCount} further verdicts are not shown here.
            </ListBoxFooter>
          ) : null}
        </>
      )}
    </ListBox>
  );
}
