import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  SEARCH_RATE_LIMIT,
  SEARCH_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/search";
import {
  SEARCH_DROP_PARAM,
  SEARCH_ORGANIZATION_PARAM,
  SEARCH_QUERY_PARAM,
} from "@/lib/constants/search-terminal";
import { SearchStage, SearchStreamEvent } from "@/lib/enums/search-terminal";
import { StructuredCompletionTimeoutError } from "@/lib/errors/ai";
import { AppError } from "@/lib/errors/common";
import { SearchRateLimitError } from "@/lib/errors/search";
import { applyIntentOverrides } from "@/lib/helpers/search/apply-intent-overrides";
import { parseSearchIntentDrops } from "@/lib/helpers/search/parse-search-intent-drops";
import { toSearchTerminalResult } from "@/lib/helpers/search/to-search-terminal-result";
import {
  searchQuerySchema,
  type SearchIntentDrop,
  type SearchStreamMessage,
} from "@/lib/schemas";
import type { EventStreamMessage } from "@/lib/types/event-stream";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import { embedQuery } from "@/server/ai/voyage";
import { getUser } from "@/server/auth";
import {
  readCachedQueryEmbedding,
  writeCachedQueryEmbedding,
} from "@/server/cache/query-embedding-cache";
import {
  readCachedSearchIntent,
  writeCachedSearchIntent,
} from "@/server/cache/search-intent-cache";
import { listCandidateRoles } from "@/server/services/role-candidates/list-candidate-roles";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { redis } from "@/server/redis";
import { rerankCandidates } from "@/server/services/search/rerank-candidates";
import { retrieveCandidates } from "@/server/services/search/retrieve-candidates";
import { scoreCandidates } from "@/server/services/search/score-candidates";
import { understandQuery } from "@/server/services/search/understand-query";
import { createEventStreamResponse } from "@/server/streaming/create-event-stream-response";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunSearchStreamInput = {
  query: string;
  drops: SearchIntentDrop[];
  signal: AbortSignal;
  /** The workspace whose search budget this run draws down. */
  organizationId: string;
  /** Whose role candidates the result frames carry, which is the searcher's own view. */
  actorUserId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Bounds spend, not abuse: every accepted search is a paid parse plus one to
// four paid reranker calls, and the intent cache covers only the first. Keyed
// per workspace so a team shares one budget rather than multiplying it by seat.
const searchRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "search",
  points: SEARCH_RATE_LIMIT,
  duration: SEARCH_RATE_LIMIT_WINDOW_SECONDS,
  // A Redis outage degrades to per-instance counting rather than blocking every
  // search, which also means local development needs no Redis running.
  insuranceLimiter: new RateLimiterMemory({
    points: SEARCH_RATE_LIMIT,
    duration: SEARCH_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

/** Shown when a stage throws something that is not a typed domain error. */
const SEARCH_FAILED_MESSAGE = "Search failed. Try again.";

// Names the cause, because the fix is genuinely "try again" here — the parse is
// cached on success, so a retry that lands is also permanently faster.
/** Shown when the query parse ran out of the time a person will wait. */
const SEARCH_TIMEOUT_MESSAGE =
  "The model took too long to read your query — this is usually a busy provider rather than anything wrong with the search.";

// Names the consequence rather than the component: "the reranker was
// unreachable" is a fact about our infrastructure that a recruiter cannot use.
/** Shown when the cross-encoder was unreachable and recall order was kept. */
const RERANK_DEGRADED_MESSAGE =
  "Our ranking service is unavailable right now, so these matches are in search order rather than our best order.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The frame's event name is read off the message rather than passed beside it,
// so the SSE event and the payload's discriminant can never drift apart.
/** Wrap each domain message in the envelope's event/data shape. */
async function* toStreamFrames(
  messages: AsyncGenerator<SearchStreamMessage>,
): AsyncGenerator<EventStreamMessage<SearchStreamEvent, SearchStreamMessage>> {
  for await (const message of messages) {
    yield { event: message.event, data: message };
  }
}

// Composed here rather than in a service, for the same reason the harness did
// it in the view. search-intent-cache.ts carries no "server-only" itself, but it
// imports @/server/redis, which does — and that package throws on import outside
// React Server Components. A service reaching the cache would therefore stop
// being importable by the Hono server and the Inngest workers.
/** Parse, recall, rerank and score, naming each stage as it begins. */
async function* runSearchStream({
  query,
  drops,
  signal,
  organizationId,
  actorUserId,
}: RunSearchStreamInput): AsyncGenerator<SearchStreamMessage> {
  let stage = SearchStage.Understand;

  try {
    // Thrown rather than returned as a 429: the catch below renders any AppError
    // as an error line, while a non-2xx status reaches the recruiter verbatim.
    try {
      await searchRateLimiter.consume(organizationId);
    } catch (error) {
      // Only a spent budget is a rate limit; a Redis outage must not read as one.
      if (error instanceof RateLimiterRes) throw new SearchRateLimitError();
      throw error;
    }

    yield { event: SearchStreamEvent.Status, stage };

    const cached = await readCachedSearchIntent(query);
    const parsedIntent =
      cached ?? (await understandQuery({ rawQuery: query, signal }));
    if (cached === null) {
      await writeCachedSearchIntent({ rawQuery: query, intent: parsedIntent });
    }

    // After the cache read, never folded into its key: a drop must not re-pay
    // for a parse, or removing a filter stops being cheap enough to encourage.
    const intent = applyIntentOverrides(parsedIntent, drops);

    yield {
      event: SearchStreamEvent.Intent,
      intent,
      isCached: cached !== null,
    };

    // Every check is a spend control, not politeness: the rerank below is the
    // only paid call left in the query path, and a closed tab should not buy it.
    if (signal.aborted) return;

    stage = SearchStage.Recall;
    yield { event: SearchStreamEvent.Status, stage };

    // Keyed on the parsed phrase, which drops never touch — so removing a filter
    // chip reuses this vector as well as the parse.
    const cachedEmbedding = await readCachedQueryEmbedding(intent.semanticQuery);
    const queryEmbedding =
      cachedEmbedding ?? (await embedQuery({ text: intent.semanticQuery }));
    if (cachedEmbedding === null) {
      await writeCachedQueryEmbedding({
        semanticQuery: intent.semanticQuery,
        embedding: queryEmbedding,
      });
    }

    const retrieval = await retrieveCandidates({ intent, queryEmbedding });

    if (signal.aborted) return;

    stage = SearchStage.Rerank;
    yield { event: SearchStreamEvent.Status, stage };

    const reranked = await rerankCandidates({
      candidates: retrieval.candidates,
      semanticQuery: intent.semanticQuery,
    });

    // A silently degraded search looks identical to a healthy one. It is the one
    // pipeline fact that changed what the reader is looking at, so it is also
    // the only one that survives the log being taken off the page.
    if (!reranked.isRerankApplied) {
      yield { event: SearchStreamEvent.Warn, text: RERANK_DEGRADED_MESSAGE };
    }

    if (signal.aborted) return;

    stage = SearchStage.Score;
    yield { event: SearchStreamEvent.Status, stage };

    const results = await scoreCandidates({
      candidates: reranked.candidates,
      intent,
    });

    if (results.length === 0) {
      yield {
        event: SearchStreamEvent.Empty,
        vectorHitCount: retrieval.vectorHitCount,
        fullTextHitCount: retrieval.fullTextHitCount,
      };
      return;
    }

    // One read for the whole page rather than one per card, so a result frame
    // already knows which roles this person is in.
    const roleCandidates = await listCandidateRoles({
      organizationId,
      actorUserId,
      candidateProfileIds: results.map((result) => result.candidateProfileId),
    });
    const roleCandidatesByCandidate = roleCandidates.reduce(
      (byCandidate, entry) =>
        byCandidate.set(entry.candidateProfileId, [
          ...(byCandidate.get(entry.candidateProfileId) ?? []),
          entry,
        ]),
      new Map<string, CandidateRoleSummary[]>(),
    );

    // One frame per person, emitted back to back and never paced: they are all
    // ready at the same instant, and a delay between them would be an animation
    // pretending to be work. The stagger on screen is a transition, not progress.
    for (const [index, result] of results.entries()) {
      yield {
        event: SearchStreamEvent.Result,
        result: toSearchTerminalResult(result),
        ordinal: index + 1,
        roleCandidates: roleCandidatesByCandidate.get(result.candidateProfileId) ?? [],
      };
    }
  } catch (error) {
    // The searcher left mid-run; nobody is on the other end to read a failure.
    if (signal.aborted) return;

    // Typed domain errors carry copy meant to be read; anything else carries
    // provider text that must never reach the page.
    yield {
      event: SearchStreamEvent.Failed,
      stage,
      message:
        error instanceof StructuredCompletionTimeoutError
          ? SEARCH_TIMEOUT_MESSAGE
          : error instanceof AppError
            ? error.message
            : SEARCH_FAILED_MESSAGE,
    };
  }
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Next rather than Hono: the session cookie is host-scoped to the web app, the
// Hono server has no auth applied, and EventSource cannot carry a bearer token.
// Same origin removes all three problems at once.
export const dynamic = "force-dynamic";

/** Stream one search, reporting every pipeline stage as it actually settles. */
export async function GET(request: Request): Promise<Response> {
  const user = await getUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const url = new URL(request.url);
  // The cap is a spend control, so it is enforced here and not only in the
  // browser: every accepted query becomes a paid model call.
  const parsed = searchQuerySchema.safeParse({
    query: url.searchParams.get(SEARCH_QUERY_PARAM) ?? "",
  });
  if (!parsed.success) {
    return new Response("Invalid query", { status: 400 });
  }

  // A non-member gets the same 404 as a workspace that does not exist, so the
  // endpoint cannot be used to test which workspace ids are real.
  const organizationId = url.searchParams.get(SEARCH_ORGANIZATION_PARAM);
  if (!organizationId) {
    return new Response("Missing workspace", { status: 400 });
  }
  const membership = await findOrganizationMember({
    organizationId,
    userId: user.id,
  });
  if (!membership) {
    return new Response("Not found", { status: 404 });
  }

  return createEventStreamResponse({
    messages: toStreamFrames(
      runSearchStream({
        query: parsed.data.query,
        drops: parseSearchIntentDrops(
          url.searchParams.getAll(SEARCH_DROP_PARAM),
        ),
        signal: request.signal,
        organizationId,
        actorUserId: user.id,
      }),
    ),
    signal: request.signal,
  });
}
