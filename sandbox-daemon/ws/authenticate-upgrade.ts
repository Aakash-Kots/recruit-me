import {
  WORKBENCH_WS_CLOSE_FORBIDDEN,
  WORKBENCH_WS_CLOSE_UNAUTHORIZED,
} from "@/lib/constants/workbench";
import { verifyWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import type { DaemonEnv } from "../daemon-env.ts";
import {
  toAcceptedSocketData,
  toRejectedSocketData,
  type WorkbenchSocketData,
} from "./connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateUpgradeInput = {
  request: Request;
  env: DaemonEnv;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A token that verifies but names another box is a different failure from one
// that does not verify at all: the first must never be retried, the second must.
/** Decide what a socket carrying this token is allowed to become. */
export async function authenticateUpgrade({
  request,
  env,
}: AuthenticateUpgradeInput): Promise<WorkbenchSocketData> {
  const token = new URL(request.url).searchParams.get("token");
  if (token === null) {
    return toRejectedSocketData(
      WORKBENCH_WS_CLOSE_UNAUTHORIZED,
      "Missing access token",
    );
  }

  const payload = await verifyWorkbenchAccessToken({
    token,
    accessSecret: env.accessSecret,
  });
  if (payload === null) {
    return toRejectedSocketData(
      WORKBENCH_WS_CLOSE_UNAUTHORIZED,
      "Invalid or expired access token",
    );
  }

  if (
    payload.sandboxId !== env.sandboxId ||
    payload.assessmentId !== env.assessmentId
  ) {
    return toRejectedSocketData(
      WORKBENCH_WS_CLOSE_FORBIDDEN,
      "This token is for another workbench",
    );
  }

  return toAcceptedSocketData();
}
