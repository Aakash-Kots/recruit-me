import { SearchIntentFacet, SearchStage } from "@/lib/enums/search-terminal";
import type { SearchCommandExample } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Shown while the stream is opening, before the first stage lands. */
export const SEARCH_STATUS_OPENING_COPY = "Starting the search…";

// One sentence per real stage boundary — no counts, no elapsed time, no
// percentage, but nothing invented either: each line changes only when the
// server says the stage changed. The copy lives here rather than on the wire so
// it can be reworded without deploying the server.
/** What the status line says while each pipeline stage runs. */
export const SEARCH_STATUS_STAGE_COPY: Record<SearchStage, string> = {
  [SearchStage.Understand]: "Reading your query…",
  [SearchStage.Recall]: "Looking through indexed profiles…",
  [SearchStage.Rerank]: "Sorting the closest matches…",
  [SearchStage.Score]:
    "Checking each person's claims against their public code…",
};

// Placeholders only from rerank onward: a card-shaped outline during "reading
// your query" would be promising people we have not found yet.
/** Stages during which placeholder cards are honest. */
export const SEARCH_SKELETON_STAGES: readonly SearchStage[] = [
  SearchStage.Rerank,
  SearchStage.Score,
];

// Three, not SEARCH_RERANK_TOP_K: laying out fifteen outlines and returning two
// people is a promise the pipeline never made.
/** Placeholder cards shown while the shortlist is still being built. */
export const SEARCH_CANDIDATE_SKELETON_COUNT = 3;

/** Seconds each later card in one batch waits before it fades in. */
export const SEARCH_CANDIDATE_ENTRANCE_STEP_SECONDS = 0.06;

/** Stagger steps before the delay saturates, so a full batch never crawls in. */
export const SEARCH_CANDIDATE_ENTRANCE_MAX_STEPS = 6;

/** Verdict rows on a card face; the rest wait behind `open N`. */
export const SEARCH_CANDIDATE_CARD_VERDICT_LIMIT = 3;

/** Topic badges shown per repository. */
export const SEARCH_CANDIDATE_CARD_TOPIC_LIMIT = 3;

/** Languages named in the facts row when the profile carries no headline. */
export const SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT = 3;

/** URL parameter carrying the raw recruiter query. */
export const SEARCH_QUERY_PARAM = "q";

// Repeated rather than comma-joined: a location can contain a comma, and a
// separator that appears inside values is a parser waiting to lose one.
/** URL parameter carrying each removed filter, repeated once per drop. */
export const SEARCH_DROP_PARAM = "drop";

// Only on the stream URL, never on the page: the page already knows its
// workspace from the path, and the stream is what the budget is charged to.
/** URL parameter naming the workspace a search run is charged to. */
export const SEARCH_ORGANIZATION_PARAM = "org";

/** The flag each droppable facet renders as. */
export const SEARCH_TERMINAL_FACET_FLAGS: Record<SearchIntentFacet, string> = {
  [SearchIntentFacet.Language]: "--lang",
  [SearchIntentFacet.Location]: "--loc",
  [SearchIntentFacet.MinYears]: "--years",
};

// Locations and years are parsed but never reach a WHERE clause, because no
// writer populates those columns yet. Shown struck-through rather than hidden:
// a filter the recruiter believes is narrowing results is worth correcting.
/** Facets the retrieval query actually filters on today. */
export const SEARCH_TERMINAL_APPLIED_FACETS: readonly SearchIntentFacet[] = [
  SearchIntentFacet.Language,
];

/** Query characters at which the counter appears, as a share of the cap. */
export const SEARCH_TERMINAL_COUNTER_VISIBLE_RATIO = 0.9;

/** Starting points offered on an empty terminal. */
export const SEARCH_TERMINAL_EXAMPLE_QUERIES: readonly string[] = [
  "senior backend engineer, go or rust, who has shipped distributed systems",
  "staff-level rust with real open-source ownership",
];

/** The command list `help` prints. */
export const SEARCH_TERMINAL_COMMAND_HELP: readonly string[] = [
  "open N          expand the evidence behind result N",
  "close N         collapse it again",
  "drop lang=go    re-run without that filter",
  "clear           reset the terminal",
  "help            print this list",
  "anything else   runs as a new search",
];

// Real syntax rather than descriptions of it, so each row can be typed as-is.
/** The commands listed beside the results, with what each one does. */
export const SEARCH_TERMINAL_COMMAND_EXAMPLES: readonly SearchCommandExample[] = [
  { example: "open 2", description: "Show evidence for result 2" },
  { example: "close 1", description: "Hide it again" },
  { example: "drop loc=europe", description: "Remove a filter" },
  { example: "clear", description: "Clear every search" },
  { example: "help", description: "List every command" },
];

/** The short name each pipeline stage shows in the run line. */
export const SEARCH_STAGE_LABELS: Record<SearchStage, string> = {
  [SearchStage.Understand]: "understand",
  [SearchStage.Recall]: "recall",
  [SearchStage.Rerank]: "rerank",
  [SearchStage.Score]: "score",
};
