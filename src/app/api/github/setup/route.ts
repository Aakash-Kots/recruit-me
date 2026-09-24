import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  GITHUB_CONNECT_PARAM,
  GITHUB_INSTALL_STATE_COOKIE,
} from "@/lib/constants/github-app";
import {
  GithubConnectOutcome,
  GithubSetupAction,
} from "@/lib/enums/github-app";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { githubInstallationCallbackSchema } from "@/lib/schemas";
import { getUser } from "@/server/auth";
import { verifyGithubInstallState } from "@/server/github/install-state";
import { connectGithubInstallation } from "@/server/services/github-app/connect-installation";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toOutcomeUrl(
  request: NextRequest,
  path: string,
  outcome: GithubConnectOutcome,
): NextResponse {
  const url = new URL(path, request.url);
  url.searchParams.set(GITHUB_CONNECT_PARAM, outcome);
  return NextResponse.redirect(url);
}

// /////////////////////////////////////////////
/* Route */
// /////////////////////////////////////////////

// GitHub's User authorization callback, not a page: the callback URL is one
// static field on the App registration and cannot carry the workspace slug, and
// consuming the single-use nonce means deleting a cookie, which a render cannot.
/** Finish an App installation and bind it to the workspace that started it. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = request.nextUrl.searchParams;

  // An install an organization owner still has to approve returns no usable
  // installation, so there is nothing to bind until they do.
  if (query.get("setup_action") === GithubSetupAction.Request) {
    return toOutcomeUrl(
      request,
      AppRoute.OrgRoot,
      GithubConnectOutcome.RequestPending,
    );
  }

  const parsed = githubInstallationCallbackSchema.safeParse({
    installationId: query.get("installation_id"),
    setupAction: query.get("setup_action"),
    state: query.get("state"),
    code: query.get("code"),
  });
  // A dropped state is the one failure with its own copy: the App is installed
  // by now, and the person has to be told to click Connect again rather than
  // left thinking it worked.
  if (!parsed.success) {
    return toOutcomeUrl(
      request,
      AppRoute.OrgRoot,
      GithubConnectOutcome.StateMissing,
    );
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(new URL(AppRoute.Login, request.url));

  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get(GITHUB_INSTALL_STATE_COOKIE)?.value;
  cookieStore.delete(GITHUB_INSTALL_STATE_COOKIE);

  const state = verifyGithubInstallState(parsed.data.state);
  if (
    state === null ||
    state.userId !== user.id ||
    // Absent when the return lands in a different browser, which the remaining
    // checks still cover; present and wrong is a replay.
    (expectedNonce !== undefined && expectedNonce !== state.nonce)
  ) {
    return toOutcomeUrl(
      request,
      AppRoute.OrgRoot,
      GithubConnectOutcome.StateMissing,
    );
  }

  try {
    const { organizationSlug } = await connectGithubInstallation({
      organizationId: state.organizationId,
      actorUserId: user.id,
      installationId: parsed.data.installationId,
      userAuthorizationCode: parsed.data.code,
    });

    return toOutcomeUrl(
      request,
      buildOrgTabRoute({
        slug: organizationSlug,
        section: OrgSection.Settings,
        tab: OrgSettingsTab.Github,
      }),
      GithubConnectOutcome.Connected,
    );
  } catch {
    // The slug lives on the result the service never returned, so a failure
    // lands on the workspace list rather than costing a lookup to decorate.
    return toOutcomeUrl(
      request,
      AppRoute.OrgRoot,
      GithubConnectOutcome.Failed,
    );
  }
}
