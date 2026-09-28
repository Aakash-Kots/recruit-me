import type { DaemonEnv } from "../daemon-env.ts";
import { buildFinalDiff } from "../git/build-final-diff.ts";
import { refuseUnauthorizedRequest } from "./refuse-unauthorized-request.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HandleFinalDiffInput = {
  request: Request;
  env: DaemonEnv;
  /** The submitted commit a follow-up box is pinned to; null on a work box or before bootstrap. */
  readCheckoutSha: () => string | null;
};

// /////////////////////////////////////////////
/* Handler */
// /////////////////////////////////////////////

// Called once, as the follow-up closes: what the candidate changed while talking
// through their submission is saved beside the recording before the box dies.
/** Answer with the follow-up's edits against the submitted commit. */
export async function handleFinalDiff({
  request,
  env,
  readCheckoutSha,
}: HandleFinalDiffInput): Promise<Response> {
  const refusal = await refuseUnauthorizedRequest({ request, env });
  if (refusal !== null) return refusal;

  const checkoutSha = readCheckoutSha();
  if (checkoutSha === null) {
    return Response.json(
      { error: { message: "This sandbox is not a bootstrapped follow-up" } },
      { status: 409 },
    );
  }

  return Response.json({ data: await buildFinalDiff(checkoutSha) });
}
