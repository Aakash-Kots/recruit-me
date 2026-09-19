import { decodeUnverifiedHmacPayload } from "@/lib/helpers/common/hmac-token";
import { harnessPushTokenPayloadSchema } from "@/lib/schemas";
import { writeConnection } from "../runtime/connection.ts";
import { writeInstalledAssessment } from "../settings/install-marker.ts";
import { writeHookSettings } from "../settings/write-hook-settings.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunConnectInput = {
  /** The push token minted on the assessment page. */
  token: string | undefined;
  /** The ingest origin the hooks post to, shown alongside the token. */
  apiOrigin: string | undefined;
};

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// The assessment id is read from the token, not the network: the signature is
// verified server-side on every push, so a decode here only picks the target.
/** Install command hooks and store the push token for the current clone. */
export async function runConnect({
  token,
  apiOrigin,
}: RunConnectInput): Promise<number> {
  if (token === undefined) {
    console.error("Usage: recruit-me-harness connect <push-token> --api <origin>");
    return 1;
  }
  if (apiOrigin === undefined) {
    console.error(
      "Missing --api <origin>. Copy the full command from the assessment page.",
    );
    return 1;
  }

  const claims = decodeUnverifiedHmacPayload({
    token,
    schema: harnessPushTokenPayloadSchema,
  });
  if (claims === null) {
    console.error("That push token is not valid. Regenerate it and try again.");
    return 1;
  }

  const origin = apiOrigin.replace(/\/+$/, "");
  const cwd = process.cwd();

  await writeConnection({
    assessmentId: claims.assessmentId,
    pushToken: token,
    apiOrigin: origin,
    pushExpiresAt: claims.expiresAt,
  });
  await writeInstalledAssessment(cwd, claims.assessmentId);

  const result = await writeHookSettings({ assessmentId: claims.assessmentId, cwd });
  if (!result.written) {
    console.error(
      `${result.settingsFile} already exists; not overwriting it.\n` +
        "Merge these hooks into it by hand:\n" +
        result.settingsJson,
    );
    return 1;
  }

  console.log(
    "recruit-me: connected. Start `claude` in this directory and your activity " +
      "is captured on-device and pushed here.",
  );
  console.log("recruit-me: to disconnect, run `bunx @recruit-me/harness disconnect`.");
  return 0;
}
