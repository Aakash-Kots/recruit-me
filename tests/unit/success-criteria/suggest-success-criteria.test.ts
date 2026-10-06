import { APIUserAbortError } from "openai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LlmCallStage } from "@/lib/enums/ai";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { StructuredCompletionTimeoutError } from "@/lib/errors/ai";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentSuccessCriterion } from "@/lib/schemas";
import { suggestSuccessCriteria } from "@/server/services/success-criteria/suggest-success-criteria";

const {
  assertOrganizationRoleMock,
  findRoleForOrganizationMock,
  searchCompanyContextMock,
  createStructuredCompletionMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  findRoleForOrganizationMock: vi.fn(),
  searchCompanyContextMock: vi.fn(),
  createStructuredCompletionMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/helpers", () => ({
  findRoleForOrganization: findRoleForOrganizationMock,
}));
vi.mock("@/server/services/company-context/search-company-context", () => ({
  searchCompanyContext: searchCompanyContextMock,
}));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion: createStructuredCompletionMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUGGESTION = {
  text: "Refunds reverse the original charge",
  priority: SuccessCriterionPriority.Should,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A list of n distinct, lint-clean criteria. */
function toCriteria(count: number): RoleAssessmentSuccessCriterion[] {
  return Array.from({ length: count }, (_, index) => ({
    text: `Endpoint ${index + 1} returns paginated results`,
    priority: SuccessCriterionPriority.Must,
  }));
}

/** Run the service on a brief with the given existing criteria. */
function suggest(criteria: RoleAssessmentSuccessCriterion[] = []) {
  return suggestSuccessCriteria({
    organizationId: "org_1",
    actorUserId: "user_1",
    roleId: "role_1",
    title: "Idempotent charges",
    body: "Build a charge endpoint that is safe to retry.",
    stackTags: ["TypeScript"],
    criteria,
    codeTaskType: null,
    codeTaskReference: null,
  });
}

/** The count line the model was asked with. */
function readRequestedCount(): string {
  const [input] = createStructuredCompletionMock.mock.calls[0] ?? [];
  const user = input.messages.at(-1).content as string;
  return user.slice(user.lastIndexOf("\n\n") + 2);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("suggestSuccessCriteria", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue({});
    findRoleForOrganizationMock
      .mockReset()
      .mockResolvedValue({ name: "Backend Engineer", description: null });
    searchCompanyContextMock
      .mockReset()
      .mockResolvedValue({ hits: [], isRerankApplied: false });
    createStructuredCompletionMock
      .mockReset()
      .mockResolvedValue({ data: { suggestions: [SUGGESTION], flags: [] } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns resolved suggestions recorded under its own stage", async () => {
    await expect(suggest()).resolves.toEqual({
      suggestions: [SUGGESTION],
      flags: [],
    });
    expect(createStructuredCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: LlmCallStage.SuccessCriteriaSuggestion,
        schemaName: "success_criteria_suggestion",
      }),
    );
  });

  test.each([
    [0, "Suggest 6 new criteria"],
    [5, "Suggest 3 new criteria"],
    [8, "Only flag existing criteria."],
  ])("with %i criteria asks: %s", async (existing, expected) => {
    await suggest(toCriteria(existing));

    expect(readRequestedCount()).toContain(expected);
  });

  test("still suggests when the company context search fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    searchCompanyContextMock.mockRejectedValue(new Error("voyage down"));

    await expect(suggest()).resolves.toEqual({
      suggestions: [SUGGESTION],
      flags: [],
    });
  });

  test("refuses a non-manager before calling the model", async () => {
    assertOrganizationRoleMock.mockRejectedValue(
      new OrganizationRoleRequiredError(),
    );

    await expect(suggest()).rejects.toBeInstanceOf(
      OrganizationRoleRequiredError,
    );
    expect(createStructuredCompletionMock).not.toHaveBeenCalled();
  });

  test("throws RoleNotFoundError for a role outside the workspace", async () => {
    findRoleForOrganizationMock.mockResolvedValue(null);

    await expect(suggest()).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(createStructuredCompletionMock).not.toHaveBeenCalled();
  });

  test("reads its own time budget running out as a timeout", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    createStructuredCompletionMock.mockRejectedValue(new APIUserAbortError());

    await expect(suggest()).rejects.toBeInstanceOf(
      StructuredCompletionTimeoutError,
    );
  });
});
