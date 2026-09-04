import { SearchTerminal } from "@/app/org/[orgSlug]/search/components/search-terminal";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { OrgSection } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { TerminalLineKind } from "@/lib/enums/search-terminal";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { buildSearchUrl } from "@/lib/helpers/search/build-search-url";
import { parseSearchIntentDrops } from "@/lib/helpers/search/parse-search-intent-drops";
import { searchQuerySchema } from "@/lib/schemas";
import type { SearchTerminalLine } from "@/lib/types/search-terminal";
import { requireWorkspace } from "@/server/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchTerminalShellProps = {
  orgSlug: string;
  rawQuery: string | null;
  rawDrops: string | string[] | undefined;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The first run's id, matched by the client so the prompt line rendered on the
// server is not appended a second time once the buffer takes over.
const FIRST_RUN_INDEX = 1;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Server-rendered so a pasted link paints something meaningful before any
// JavaScript runs: the echoed prompt and any validation error are here, while
// results necessarily wait for the stream.
/** Gates access, validates the URL, and seeds the terminal's first paint. */
export async function SearchTerminalShell({
  orgSlug,
  rawQuery,
  rawDrops,
}: SearchTerminalShellProps) {
  // Repeats the layout's gate so this component is safe on its own, and because
  // requireWorkspace is memoized per render the second call costs nothing.
  const workspace = await requireWorkspace(orgSlug);
  const searchRoute = buildOrgRoute({ slug: orgSlug, section: OrgSection.Search });

  const drops = parseSearchIntentDrops(rawDrops);

  // Enforced here as well as in the browser: a query pasted from a chat window
  // never passed through the input, and every accepted query is a paid call.
  const parsed =
    rawQuery === null ? null : searchQuerySchema.safeParse({ query: rawQuery });
  const validQuery = parsed?.success === true ? parsed.data.query : null;

  const promptLines: SearchTerminalLine[] =
    rawQuery === null
      ? []
      : [
          {
            id: `${FIRST_RUN_INDEX}:prompt`,
            kind: TerminalLineKind.Prompt,
            rawQuery,
          },
        ];

  const errorLines: SearchTerminalLine[] =
    parsed?.success === false
      ? [
          {
            id: `${FIRST_RUN_INDEX}:error`,
            kind: TerminalLineKind.Error,
            text: `query is ${rawQuery?.length ?? 0} characters; the limit is ${SEARCH_QUERY_MAX_CHARACTERS}. trim it and press enter.`,
            stage: null,
          },
        ]
      : [];

  return (
    <SearchTerminal
      initialLines={[...promptLines, ...errorLines]}
      initialRunIndex={FIRST_RUN_INDEX}
      pendingQuery={validQuery}
      // Kept out of the draft so a rejected query stays editable rather than
      // being silently discarded.
      initialDraft={parsed?.success === false ? (rawQuery ?? "") : ""}
      streamUrl={
        validQuery === null
          ? null
          : buildSearchUrl({
              query: validQuery,
              drops,
              route: AppRoute.SearchStream,
              organizationId: workspace.organizationId,
            })
      }
      drops={drops}
      searchRoute={searchRoute}
      viewerUserId={workspace.userId}
    />
  );
}
