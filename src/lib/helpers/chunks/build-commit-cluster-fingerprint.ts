import {
  CHUNK_MAX_CHARACTERS,
  CHUNK_TEMPLATE_VERSION,
  COMMIT_CLUSTER_PROMPT_VERSION,
} from "@/lib/constants/chunks";
import type { CommitClusterPromptSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Hash everything that decides a stored cluster summary, so a resync can tell
 * whether to pay for the call before there is any content to compare against.
 */
export async function buildCommitClusterFingerprint(
  source: CommitClusterPromptSource,
): Promise<string> {
  // JSON rather than a joined string: it escapes its own delimiters, so no
  // repository name or commit message can spell a separator and collide with a
  // genuinely different cluster.
  const material = JSON.stringify([
    COMMIT_CLUSTER_PROMPT_VERSION,
    // The rendered form and its truncation, which the model does not decide: a
    // header change this hash cannot see is one that never reaches the corpus.
    CHUNK_TEMPLATE_VERSION,
    CHUNK_MAX_CHARACTERS,
    source.ownerLogin,
    source.name,
    source.windowKey,
    // Held apart from the messages because it is rendered in the chunk header and
    // can move when the commits fed to the model do not.
    source.commitCount,
    source.languages,
    // Message text and not just shas: ingestion overwrites an amended commit's
    // message in place, so a sha-only hash would never notice the rewrite.
    source.messages.map((message) => [message.sha, message.message]),
  ]);

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(material),
  );

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
