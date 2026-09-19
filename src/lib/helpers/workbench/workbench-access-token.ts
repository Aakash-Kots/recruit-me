import { WORKBENCH_ACCESS_TOKEN_TTL_MS } from "@/lib/constants/workbench";
import {
  signHmacToken,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import {
  workbenchAccessTokenPayloadSchema,
  type WorkbenchAccessTokenPayload,
} from "@/lib/schemas";
import type {
  MintedWorkbenchAccessToken,
  MintWorkbenchAccessTokenInput,
  VerifyWorkbenchAccessTokenInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Access token */
// /////////////////////////////////////////////

// Signed with the sandbox's derived secret, not the root one, so a token that
// leaks unlocks exactly one box and only until it expires.
/** Mint the short-lived credential the browser presents at the socket upgrade. */
export async function mintWorkbenchAccessToken({
  assessmentId,
  sandboxId,
  userId,
  accessSecret,
}: MintWorkbenchAccessTokenInput): Promise<MintedWorkbenchAccessToken> {
  const payload: WorkbenchAccessTokenPayload = {
    assessmentId,
    sandboxId,
    userId,
    expiresAt: Date.now() + WORKBENCH_ACCESS_TOKEN_TTL_MS,
  };

  return {
    token: await signHmacToken({ payload, accessSecret }),
    expiresAt: payload.expiresAt,
  };
}

/** The claims of a token that is well-formed, correctly signed, and unexpired. */
export function verifyWorkbenchAccessToken({
  token,
  accessSecret,
}: VerifyWorkbenchAccessTokenInput): Promise<WorkbenchAccessTokenPayload | null> {
  return verifyHmacToken({
    token,
    accessSecret,
    schema: workbenchAccessTokenPayloadSchema,
  });
}
