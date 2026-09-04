import type { VariantProps } from "class-variance-authority";
import { ArrowsClockwise } from "@phosphor-icons/react/ssr";
import { CLAIM_TYPE_LABELS, CLAIM_VERDICT_LABELS } from "@/lib/constants/claims";
import { ClaimVerdict } from "@/lib/enums/claims";
import type { ClaimVerdictItem, ClaimVerdictsView } from "@/lib/types/claims";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimVerdictsCardProps = {
  verdicts: ClaimVerdictsView | null;
  /** True while extraction is still running, so kept verdicts read as current. */
  isRecheckingClaims: boolean;
};

type VerificationProgressProps = {
  verdicts: ClaimVerdictsView;
};

type ClaimVerdictRowProps = {
  item: ClaimVerdictItem;
};

/** Derived from the primitive so the two cannot drift apart. */
type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `unsupported` is deliberately neutral rather than a warning. It is the most
// common verdict of the five, and styling silence as a problem would tell a
// candidate their private work counts against them.
const VERDICT_BADGE_VARIANTS: Record<ClaimVerdict, BadgeVariant> = {
  [ClaimVerdict.Corroborated]: "default",
  [ClaimVerdict.PartiallyCorroborated]: "secondary",
  [ClaimVerdict.Unsupported]: "outline",
  [ClaimVerdict.Contradicted]: "destructive",
  [ClaimVerdict.NotVerifiable]: "outline",
};

const SUMMARY_VERDICTS: readonly ClaimVerdict[] = [
  ClaimVerdict.Corroborated,
  ClaimVerdict.PartiallyCorroborated,
  ClaimVerdict.Unsupported,
  ClaimVerdict.Contradicted,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function VerificationProgress({ verdicts }: VerificationProgressProps) {
  return (
    <dl className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">Checked</dt>
        <dd>
          {verdicts.adjudicatedCount} of {verdicts.verifiableClaimCount} claims
        </dd>
      </div>

      {verdicts.pendingCount > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Still queued</dt>
          <dd>{verdicts.pendingCount}</dd>
        </div>
      ) : null}

      {verdicts.notVerifiableCount > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Nothing public could check</dt>
          <dd>{verdicts.notVerifiableCount}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function ClaimVerdictRow({ item }: ClaimVerdictRowProps) {
  return (
    <li className="border-border/60 flex flex-col gap-2 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={VERDICT_BADGE_VARIANTS[item.verdict]}>
          {CLAIM_VERDICT_LABELS[item.verdict]}
        </Badge>
        <span className="text-muted-foreground text-xs">
          {CLAIM_TYPE_LABELS[item.claimType]} · {item.subject} ·{" "}
          {Math.round(item.confidence * 100)}% confidence
        </span>
      </div>

      <p className="text-sm font-medium">{item.statement}</p>
      <p className="text-muted-foreground text-sm">{item.rationale}</p>

      <div className="flex flex-wrap items-center gap-2">
        {/* The citation trail is the point of the feature: a verdict a reader
            cannot click through to is a story rather than an audit record. */}
        {item.citedRepositories.map((citation) => (
          <a
            key={citation.githubRepositoryId}
            href={`https://github.com/${citation.nameWithOwner}`}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground cursor-pointer font-mono text-xs underline underline-offset-4"
          >
            {citation.nameWithOwner}
          </a>
        ))}
        {item.citedCommitCount > 0 ? (
          <span className="text-muted-foreground text-xs">
            {item.citedCommitCount} commit
            {item.citedCommitCount === 1 ? "" : "s"} cited
          </span>
        ) : null}
        {/* An ISO slice, not a locale format: the server's timezone is not the
            reader's, and the mismatch would hydrate inconsistently. */}
        <time
          dateTime={item.adjudicatedAt.toISOString()}
          className="text-muted-foreground ml-auto text-xs"
        >
          {item.adjudicatedAt.toISOString().slice(0, 10)}
        </time>
      </div>
    </li>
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
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Claim verification</CardTitle>
        <CardDescription>
          Each claim from your resume is checked against your public GitHub
          history, and every verdict shows the repositories it rested on.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/* The verdicts you kept stay on screen throughout: only the claims that
            changed are being re-checked, so nothing here is stale. */}
        {isRecheckingClaims ? (
          <Alert>
            <ArrowsClockwise weight="bold" />
            <AlertDescription>
              We&rsquo;re checking the claims from your latest resume. New
              verdicts appear as they&rsquo;re ready.
            </AlertDescription>
          </Alert>
        ) : null}

        {verdicts === null ? (
          <p className="text-muted-foreground text-sm">
            Your claims are checked once a resume has been parsed.
          </p>
        ) : (
          <>
            <VerificationProgress verdicts={verdicts} />

            <div className="flex flex-wrap gap-2">
              {SUMMARY_VERDICTS.map((verdict) => (
                <Badge key={verdict} variant={VERDICT_BADGE_VARIANTS[verdict]}>
                  {CLAIM_VERDICT_LABELS[verdict]} {verdicts.verdictCounts[verdict]}
                </Badge>
              ))}
            </div>

            {verdicts.verdictCounts[ClaimVerdict.Unsupported] > 0 ? (
              <p className="text-muted-foreground text-sm">
                &ldquo;Couldn&rsquo;t check&rdquo; means we found nothing either
                way — most professional work lives in private repositories. It is
                not counted against you.
              </p>
            ) : null}

            {verdicts.items.length > 0 ? (
              <ul className="flex flex-col gap-4">
                {verdicts.items.map((item) => (
                  <ClaimVerdictRow key={item.profileClaimId} item={item} />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                No verdicts yet. Connect GitHub and give the check a few minutes.
              </p>
            )}

            {/* Every cap reports what it dropped: a silently shortened list
                reads as the whole picture. */}
            {verdicts.hiddenCount > 0 ? (
              <p className="text-muted-foreground text-sm">
                {verdicts.hiddenCount} further verdicts are not shown here.
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
