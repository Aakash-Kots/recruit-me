import { and, eq, isNull } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureDevice } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeAgenticDeviceInput = {
  candidateProfileId: string;
  deviceId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped by both ids because the page passes a device id from the client; a
// device owned by another profile reads as not found. Idempotent, and the
// device's captured data is kept.
/** Revoke a candidate's device so its token is refused on its next request. */
export async function revokeAgenticDevice({
  candidateProfileId,
  deviceId,
  database = db,
}: RevokeAgenticDeviceInput): Promise<void> {
  const [owned] = await database
    .select({ id: agenticCaptureDevice.id })
    .from(agenticCaptureDevice)
    .where(
      and(
        eq(agenticCaptureDevice.id, deviceId),
        eq(agenticCaptureDevice.candidateProfileId, candidateProfileId),
      ),
    )
    .limit(1);
  if (!owned) throw new NotFoundError("Device not found");

  await database
    .update(agenticCaptureDevice)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(agenticCaptureDevice.id, deviceId),
        isNull(agenticCaptureDevice.revokedAt),
      ),
    );
}
