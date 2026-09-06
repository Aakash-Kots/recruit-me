import { describe, expect, test } from "vitest";
import { ASSESSMENT_COMMIT_PAGE_SIZE } from "@/lib/constants/assessments";
import { buildAssessmentCommitsQuery } from "@/lib/helpers/github/build-assessment-commits-query";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INPUT = {
  ownerLogin: "acme",
  repositoryName: "assessment-octocat-parser",
  qualifiedRef: "refs/heads/main",
  since: "2026-09-01T00:00:00Z",
  cursor: "Y3Vyc29yOjE=",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAssessmentCommitsQuery", () => {
  test("sends the owner, name, ref, cursor and since as variables", () => {
    expect(buildAssessmentCommitsQuery(INPUT).variables).toEqual({
      owner: "acme",
      name: "assessment-octocat-parser",
      qualifiedRef: "refs/heads/main",
      pageSize: ASSESSMENT_COMMIT_PAGE_SIZE,
      cursor: "Y3Vyc29yOjE=",
      since: "2026-09-01T00:00:00Z",
    });
  });

  test("never interpolates a ref into the query text", () => {
    expect(buildAssessmentCommitsQuery(INPUT).query).not.toContain(
      "refs/heads/main",
    );
  });

  test("walks the whole history when there is no watermark", () => {
    const { variables } = buildAssessmentCommitsQuery({
      ...INPUT,
      since: null,
      cursor: null,
    });

    expect(variables.since).toBeNull();
    expect(variables.cursor).toBeNull();
  });

  test.each([
    ["parents { totalCount }"],
    ["author { user { login } }"],
    ["changedFilesIfAvailable"],
    ["rateLimit"],
    ["pageInfo { hasNextPage endCursor }"],
  ])("selects %s", (selection) => {
    expect(buildAssessmentCommitsQuery(INPUT).query).toContain(selection);
  });

  test("applies no author filter, so every commit is walked and marked", () => {
    expect(buildAssessmentCommitsQuery(INPUT).query).not.toContain("author:");
  });
});
