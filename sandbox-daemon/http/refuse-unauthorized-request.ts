import { verifyWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import type { DaemonEnv } from "../daemon-env.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RefuseUnauthorizedRequestInput = {
  request: Request;
  env: DaemonEnv;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BEARER_PREFIX = "Bearer ";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The server's HTTP calls carry an access token minted for this sandbox, so a
// token for another box or assessment is refused even when it verifies.
/** The 401 to answer with, or null when the request carries this sandbox's access token. */
export async function refuseUnauthorizedRequest({
  request,
  env,
}: RefuseUnauthorizedRequestInput): Promise<Response | null> {
  const header = request.headers.get("Authorization");
  const token =
    header !== null && header.startsWith(BEARER_PREFIX)
      ? header.slice(BEARER_PREFIX.length)
      : null;
  if (token === null) {
    return Response.json(
      { error: { message: "Missing access token" } },
      { status: 401 },
    );
  }

  const payload = await verifyWorkbenchAccessToken({
    token,
    accessSecret: env.accessSecret,
  });
  if (
    payload === null ||
    payload.sandboxId !== env.sandboxId ||
    payload.assessmentId !== env.assessmentId
  ) {
    return Response.json(
      { error: { message: "Invalid or expired access token" } },
      { status: 401 },
    );
  }

  return null;
}
