import { redirect } from "next/navigation";
import { Warning } from "@phosphor-icons/react/ssr";
import { CandidateMatchList } from "@/app/dashboard/search/components/candidate-match-list";
import { SearchIntentCard } from "@/app/dashboard/search/components/search-intent-card";
import { SearchQueryForm } from "@/app/dashboard/search/components/search-query-form";
import { AppRoute } from "@/lib/enums/routes";
import { AppError } from "@/lib/errors/common";
import { searchQuerySchema } from "@/lib/schemas";
import type { SearchOutcome } from "@/lib/types/search";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { getUser } from "@/server/auth";
import {
  readCachedSearchIntent,
  writeCachedSearchIntent,
} from "@/server/cache/search-intent-cache";
import { rerankCandidates } from "@/server/services/search/rerank-candidates";
import { retrieveCandidates } from "@/server/services/search/retrieve-candidates";
import { scoreCandidates } from "@/server/services/search/score-candidates";
import { understandQuery } from "@/server/services/search/understand-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchViewProps = {
  rawQuery: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Composed here rather than in a service: the cache reaches Redis through a
// Next-only module, and a service that imported it could no longer be imported
// by the Hono server or the Inngest workers.
/** Parse the query, recall against the corpus, then rerank and weigh evidence. */
async function runSearch(query: string): Promise<SearchOutcome> {
  const cached = await readCachedSearchIntent(query);
  const intent = cached ?? (await understandQuery({ rawQuery: query }));
  if (cached === null) {
    await writeCachedSearchIntent({ rawQuery: query, intent });
  }

  // Strictly sequential: each stage narrows what the next one is paid to read.
  // Reranking before any evidence lookup is the largest cost decision in the
  // query path — it drops ~35 people no verdict join should ever be run for.
  const retrieval = await retrieveCandidates({ intent });
  const reranked = await rerankCandidates({
    candidates: retrieval.candidates,
    semanticQuery: intent.semanticQuery,
  });
  const scored = await scoreCandidates({
    candidates: reranked.candidates,
    intent,
  });

  return {
    intent,
    retrieval,
    results: scored.results,
    isIntentCached: cached !== null,
    isRerankApplied: reranked.isRerankApplied,
    relevantClaimCount: scored.relevantClaimCount,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Runs one search and renders what was understood and who came back. */
export async function SearchView({ rawQuery }: SearchViewProps) {
  // Repeats the layout's gate so this component is safe on its own, and because
  // getUser is memoized per render the second call costs nothing.
  if (!(await getUser())) redirect(AppRoute.Login);

  const header = (
    <div className="flex flex-col gap-2">
      <h1 className="text-xl font-semibold tracking-tight">Search</h1>
      <p className="text-muted-foreground text-sm">
        Recalled, reranked, then scored against adjudicated claim verdicts.
        Breakdowns are shown raw — this is a harness, not the recruiter UI.
      </p>
    </div>
  );

  if (rawQuery === null) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <SearchQueryForm defaultQuery={null} />
      </div>
    );
  }

  // The character cap is enforced here rather than in the browser alone: every
  // accepted query becomes a paid model call.
  const parsed = searchQuerySchema.safeParse({ query: rawQuery });
  if (!parsed.success) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <SearchQueryForm defaultQuery={rawQuery} />
        <Alert variant="destructive">
          <Warning weight="fill" />
          <AlertDescription>
            Enter a query of 1 to 500 characters.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  let outcome: SearchOutcome | null = null;
  let errorMessage: string | null = null;
  try {
    outcome = await runSearch(parsed.data.query);
  } catch (error) {
    // Typed domain errors carry copy meant to be read; anything else carries
    // provider text that must not reach the page.
    errorMessage =
      error instanceof AppError ? error.message : "Search failed. Try again.";
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      <SearchQueryForm defaultQuery={parsed.data.query} />

      {errorMessage ? (
        <Alert variant="destructive">
          <Warning weight="fill" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {outcome ? (
        <>
          <SearchIntentCard outcome={outcome} />
          <CandidateMatchList outcome={outcome} />
        </>
      ) : null}
    </div>
  );
}
