import type { SearchOutcome } from "@/lib/types/search";
import { Badge } from "@/shadcn-components/badge";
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

type SearchIntentCardProps = {
  outcome: SearchOutcome;
};

type IntentRowProps = {
  label: string;
  values: string[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function IntentRow({ label, values }: IntentRowProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="flex flex-wrap justify-end gap-1">
        {values.length === 0 ? (
          <span className="text-muted-foreground">none</span>
        ) : (
          values.map((value) => (
            <Badge key={value} variant="secondary" className="font-mono">
              {value}
            </Badge>
          ))
        )}
      </dd>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** What the query was understood to mean, and what each retrieval path returned. */
export function SearchIntentCard({ outcome }: SearchIntentCardProps) {
  const { intent, retrieval } = outcome;
  const unapplied = [
    ...intent.locations,
    ...(intent.minYearsExperience === null
      ? []
      : [`${intent.minYearsExperience}+ years`]),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Understood as</CardTitle>
        <CardDescription>
          Read this before trusting the results — a misparse here explains an
          empty page better than the page can.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-start justify-between gap-4">
            <dt className="text-muted-foreground shrink-0">Embedded as</dt>
            <dd className="text-right">{intent.semanticQuery}</dd>
          </div>

          {/* Shown in their stored, normalized form rather than prettified: this
              is the exact string the language filter matches on, and seeing it
              is the difference between "no results" and "no results, because". */}
          <IntentRow label="Languages" values={intent.languages} />
          <IntentRow label="Claims to verify" values={intent.claimsToVerify} />
          <IntentRow label="Soft signals" values={intent.softSignals} />
        </dl>

        {unapplied.length > 0 ? (
          <div className="border-border/60 flex flex-col gap-2 rounded-md border border-dashed p-3">
            <p className="text-sm font-medium">Parsed but not applied</p>
            <div className="flex flex-wrap gap-1">
              {unapplied.map((value) => (
                <Badge key={value} variant="outline">
                  {value}
                </Badge>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">
              No profile records a location or years of experience yet, so
              filtering on these would return nobody. They are shown rather than
              applied silently.
            </p>
          </div>
        ) : null}

        {/* Every count here exists to make a silent degradation loud. A search
            that fell back to recall order, or whose evidence term weighed
            nothing, otherwise renders identically to a healthy one. */}
        <p className="text-muted-foreground text-xs">
          Intent {outcome.isIntentCached ? "cached" : "parsed"} ·{" "}
          {retrieval.vectorHitCount} vector hits ·{" "}
          {retrieval.fullTextHitCount} full-text hits ·{" "}
          {outcome.isRerankApplied
            ? `reranked to ${outcome.results.length}`
            : "rerank unavailable, showing recall order"}{" "}
          · {outcome.relevantClaimCount} relevant claims
          {outcome.relevantClaimCount === 0
            ? " (evidence term inactive)"
            : null}
          {retrieval.isIterativeScanEnabled
            ? null
            : " · iterative index scan unavailable, so the vector path may under-return"}
        </p>
      </CardContent>
    </Card>
  );
}
