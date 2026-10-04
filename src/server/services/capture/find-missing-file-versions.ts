import { and, eq, inArray } from "drizzle-orm";
import { parseSnapshotManifest } from "@/lib/helpers/harness/parse-snapshot-manifest";
import { toManifestFileShas } from "@/lib/helpers/harness/to-manifest-file-shas";
import { db } from "@/server/db/client";
import { captureFileVersion } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindMissingFileVersionsInput = {
  scopeId: string;
  /** The window's raw `git diff-tree -z --raw` output. */
  manifest: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Parsed exactly as the upload will be, so a credential file's sha is never
// asked for and never sent.
/** List the file versions a snapshot window names that the scope doesn't hold yet. */
export async function findMissingFileVersions({
  scopeId,
  manifest,
}: FindMissingFileVersionsInput): Promise<string[]> {
  const named = toManifestFileShas(parseSnapshotManifest(manifest).files);
  if (named.length === 0) return [];
  const held = await db
    .select({ gitSha: captureFileVersion.gitSha })
    .from(captureFileVersion)
    .where(
      and(
        eq(captureFileVersion.scopeId, scopeId),
        inArray(captureFileVersion.gitSha, named),
      ),
    );
  const heldShas = new Set(held.map(({ gitSha }) => gitSha));
  return named.filter((sha) => !heldShas.has(sha));
}
