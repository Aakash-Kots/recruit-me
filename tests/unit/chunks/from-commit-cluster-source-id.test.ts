import { describe, expect, test } from "vitest";
import { fromCommitClusterSourceId } from "@/lib/helpers/chunks/from-commit-cluster-source-id";
import { toCommitClusterSourceId } from "@/lib/helpers/chunks/to-commit-cluster-source-id";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("fromCommitClusterSourceId", () => {
  // The two helpers are the only places that know the format, so a drift between
  // them would silently drop every cluster out of the depth and recency terms.
  test("round-trips whatever the writer produced", () => {
    const cluster = {
      githubRepositoryId: "3f1c2b9e-0a44-4c1d-9b77-2e6d5a8c1f30",
      windowKey: "2023-Q1",
    };

    expect(fromCommitClusterSourceId(toCommitClusterSourceId(cluster))).toEqual(
      cluster,
    );
  });

  test("a source id from another chunk type is not a cluster", () => {
    expect(fromCommitClusterSourceId("3f1c2b9e-0a44-4c1d-9b77-2e6d5a8c1f30")).toBe(
      null,
    );
  });

  test("a missing half is rejected rather than half-parsed", () => {
    expect(fromCommitClusterSourceId("repo-1:")).toBe(null);
    expect(fromCommitClusterSourceId(":2023-Q1")).toBe(null);
    expect(fromCommitClusterSourceId("")).toBe(null);
  });
});
