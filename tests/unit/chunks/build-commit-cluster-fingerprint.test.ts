import { describe, expect, test } from "vitest";
import { buildCommitClusterFingerprint } from "@/lib/helpers/chunks/build-commit-cluster-fingerprint";
import type { CommitClusterPromptSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildSource(
  overrides: Partial<CommitClusterPromptSource> = {},
): CommitClusterPromptSource {
  return {
    ownerLogin: "acme",
    name: "payments-gateway",
    windowKey: "2024-Q1",
    commitCount: 142,
    languages: ["Go", "PostgreSQL"],
    messages: [
      { sha: "aaa111", message: "Add idempotency keys to settlement retries" },
      { sha: "bbb222", message: "Verify Stripe webhook signatures" },
    ],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCommitClusterFingerprint", () => {
  // The whole cost control rests on this: an unchanged window must hash the same
  // every run, or every resync re-pays for every summary.
  test("the same cluster hashes identically across calls", async () => {
    const [first, second] = await Promise.all([
      buildCommitClusterFingerprint(buildSource()),
      buildCommitClusterFingerprint(buildSource()),
    ]);

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  // Ingestion overwrites an amended commit's message in place, so a sha-only
  // hash would serve a summary of text that no longer exists.
  test("a changed message under an unchanged sha moves the hash", async () => {
    const before = await buildCommitClusterFingerprint(buildSource());
    const after = await buildCommitClusterFingerprint(
      buildSource({
        messages: [
          { sha: "aaa111", message: "Add idempotency keys, retry-safe" },
          { sha: "bbb222", message: "Verify Stripe webhook signatures" },
        ],
      }),
    );

    expect(after).not.toBe(before);
  });

  // The count is rendered in the chunk header, so it can move while the messages
  // fed to the model do not.
  test("a changed commit count moves the hash on its own", async () => {
    const before = await buildCommitClusterFingerprint(buildSource());
    const after = await buildCommitClusterFingerprint(
      buildSource({ commitCount: 143 }),
    );

    expect(after).not.toBe(before);
  });

  test("the header inputs are part of the hash", async () => {
    const before = await buildCommitClusterFingerprint(buildSource());

    await expect(
      buildCommitClusterFingerprint(buildSource({ name: "payments-core" })),
    ).resolves.not.toBe(before);
    await expect(
      buildCommitClusterFingerprint(buildSource({ languages: ["Go"] })),
    ).resolves.not.toBe(before);
  });

  // JSON encoding escapes its own delimiters, so no message can spell a
  // separator and collide with a genuinely different cluster.
  test("field boundaries cannot be forged from message text", async () => {
    const first = await buildCommitClusterFingerprint(
      buildSource({ messages: [{ sha: "aaa111", message: "one" }] }),
    );
    const second = await buildCommitClusterFingerprint(
      buildSource({ messages: [{ sha: "aaa111", message: "one" }] }),
    );
    const forged = await buildCommitClusterFingerprint(
      buildSource({ messages: [{ sha: "aaa", message: "111,one" }] }),
    );

    expect(first).toBe(second);
    expect(forged).not.toBe(first);
  });
});
