import { SearchTerminal } from "@/app/org/[orgSlug]/search/components/search-terminal";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus } from "@/lib/enums/roles";
import { AppRoute } from "@/lib/enums/routes";
import {
  TerminalLineKind,
  TerminalLineScope,
} from "@/lib/enums/search-terminal";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { buildSearchUrl } from "@/lib/helpers/search/build-search-url";
import { parseSearchIntentDrops } from "@/lib/helpers/search/parse-search-intent-drops";
import { searchQuerySchema } from "@/lib/schemas";
import type { SendAssessmentContext } from "@/lib/types/roles";
import type { SearchTerminalLine } from "@/lib/types/search-terminal";
import { requireWorkspace } from "@/server/organizations";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";
import { listRoles } from "@/server/services/roles/list-roles";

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

  // Closed roles and roles with no active brief are left out rather than
  // disabled: sending for one is refused anyway, so offering it would mislead.
  const canSend = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const openRoles = canSend
    ? (
        await listRoles({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
        })
      ).filter((role) => role.status === RoleStatus.Open)
    : [];
  const roleAssessments =
    openRoles.length === 0
      ? []
      : await listRoleAssessments({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
          roleIds: openRoles.map((role) => role.id),
        });
  const assessmentsByRoleId = new Map(
    roleAssessments.map((entry) => [
      entry.roleId,
      entry.roleAssessments.filter(
        (roleAssessment) =>
          roleAssessment.brief.status === AssessmentBriefStatus.Active,
      ),
    ]),
  );
  const sendAssessment: SendAssessmentContext = {
    organizationId: workspace.organizationId,
    orgSlug,
    canSend,
    roles: openRoles.flatMap((role) => {
      const sendable = assessmentsByRoleId.get(role.id) ?? [];
      return sendable.length === 0
        ? []
        : [{ id: role.id, name: role.name, roleAssessments: sendable }];
    }),
  };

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
            scope: TerminalLineScope.Command,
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
      sendAssessment={sendAssessment}
    />
  );
}
