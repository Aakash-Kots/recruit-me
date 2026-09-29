import { eq } from "drizzle-orm";
import { AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS } from "@/lib/constants/agentic-profile";
import { AgenticDeviceUnauthorizedError } from "@/lib/errors/agentic-profile";
import { toAgenticCaptureConsentVersion } from "@/lib/helpers/agentic-profile/to-agentic-capture-consent-version";
import { summarizeErrorForLog } from "@/lib/helpers/common/summarize-error-for-log";
import type { AuthenticatedAgenticDevice } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureDevice, candidateProfile, user } from "@/server/db/schema";
import { hashAgenticDeviceToken } from "@/server/services/agentic-profile/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateAgenticDeviceInput = {
  deviceToken: string;
  /** The version the CLI reported on this request, or null when it sent none. */
  cliVersion: string | null;
  receivedAt: Date;
  database?: DbOrTransaction;
};

type TouchAgenticDeviceInput = {
  deviceId: string;
  cliVersion: string | null;
  receivedAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function touchAgenticDevice({
  deviceId,
  cliVersion,
  receivedAt,
  database,
}: TouchAgenticDeviceInput): Promise<void> {
  await database
    .update(agenticCaptureDevice)
    .set({
      lastSeenAt: receivedAt,
      ...(cliVersion === null ? {} : { cliVersion }),
    })
    .where(eq(agenticCaptureDevice.id, deviceId));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A missing and a revoked device are the same error, so a caller cannot probe
// which tokens once existed. The last-seen write is throttled and never awaited:
// a hook fires on every turn, and the device list only needs minute freshness.
/** Resolve the device token a CLI presents to its device and the candidate it captures for. */
export async function authenticateAgenticDevice({
  deviceToken,
  cliVersion,
  receivedAt,
  database = db,
}: AuthenticateAgenticDeviceInput): Promise<AuthenticatedAgenticDevice> {
  const [found] = await database
    .select({
      id: agenticCaptureDevice.id,
      candidateProfileId: agenticCaptureDevice.candidateProfileId,
      consentVersion: agenticCaptureDevice.consentVersion,
      cliVersion: agenticCaptureDevice.cliVersion,
      lastSeenAt: agenticCaptureDevice.lastSeenAt,
      revokedAt: agenticCaptureDevice.revokedAt,
      email: user.email,
    })
    .from(agenticCaptureDevice)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, agenticCaptureDevice.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(agenticCaptureDevice.tokenHash, hashAgenticDeviceToken(deviceToken)))
    .limit(1);
  if (!found || found.revokedAt !== null) {
    throw new AgenticDeviceUnauthorizedError();
  }

  const isLastSeenStale =
    found.lastSeenAt === null ||
    receivedAt.getTime() - found.lastSeenAt.getTime() >=
      AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS;
  const hasNewCliVersion = cliVersion !== null && cliVersion !== found.cliVersion;
  if (isLastSeenStale || hasNewCliVersion) {
    void touchAgenticDevice({
      deviceId: found.id,
      cliVersion,
      receivedAt,
      database,
    }).catch((error: unknown) => {
      console.error(
        "[agentic-profile] Failed to record device last-seen:",
        summarizeErrorForLog(error),
      );
    });
  }

  return {
    deviceId: found.id,
    candidateProfileId: found.candidateProfileId,
    consentVersion: toAgenticCaptureConsentVersion(found.consentVersion),
    candidateEmail: found.email,
  };
}
