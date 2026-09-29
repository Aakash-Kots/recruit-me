import { desc, eq } from "drizzle-orm";
import { toAgenticCaptureConsentVersion } from "@/lib/helpers/agentic-profile/to-agentic-capture-consent-version";
import type { AgenticDeviceSummary } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureDevice } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAgenticDevicesInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Revoked devices are included: the candidate page shows everything we hold,
// and a revoked device's captured data is kept until the candidate deletes it.
/** Every device a candidate has connected, newest first. */
export async function listAgenticDevices({
  candidateProfileId,
  database = db,
}: ListAgenticDevicesInput): Promise<AgenticDeviceSummary[]> {
  const rows = await database
    .select({
      id: agenticCaptureDevice.id,
      hostname: agenticCaptureDevice.hostname,
      platform: agenticCaptureDevice.platform,
      cliVersion: agenticCaptureDevice.cliVersion,
      consentVersion: agenticCaptureDevice.consentVersion,
      createdAt: agenticCaptureDevice.createdAt,
      lastSeenAt: agenticCaptureDevice.lastSeenAt,
      revokedAt: agenticCaptureDevice.revokedAt,
    })
    .from(agenticCaptureDevice)
    .where(eq(agenticCaptureDevice.candidateProfileId, candidateProfileId))
    .orderBy(desc(agenticCaptureDevice.createdAt));

  return rows.map((row) => ({
    ...row,
    consentVersion: toAgenticCaptureConsentVersion(row.consentVersion),
  }));
}
