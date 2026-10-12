import { beforeEach, describe, expect, test, vi } from "vitest";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import { buildRoleAssessmentRow } from "./_build-role-assessment-row";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationRoleMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));

const { setRoleAssessmentRankingPreset } = await import(
  "@/server/services/roles/set-role-assessment-ranking-preset"
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The update's WHERE filters out archived rows, so a missing or archived row
// comes back as no rows at all.
function recordUpdate(row: RoleAssessment | null) {
  return createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Update && row !== null
      ? [{ ...row, ...query.set }]
      : [],
  );
}

function setPreset(database: DbOrTransaction) {
  return setRoleAssessmentRankingPreset({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleAssessmentId: "ra_1",
    rankingWeightPreset: RankingWeightPreset.SeniorOwnership,
    database,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("setRoleAssessmentRankingPreset", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
  });

  test("writes only the preset on the workspace's live row", async () => {
    const { database, queries } = recordUpdate(buildRoleAssessmentRow());

    const updated = await setPreset(database);

    const write = queries().find(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(write?.set).toEqual({
      rankingWeightPreset: RankingWeightPreset.SeniorOwnership,
    });
    expect(toWhereParams(write as RecordedQuery)).toEqual([
      "ra_1",
      "org_1",
      RoleAssessmentStatus.Archived,
    ]);
    expect(updated.settings.rankingWeightPreset).toBe(
      RankingWeightPreset.SeniorOwnership,
    );
    expect(updated.version).toBe(1);
  });

  test("throws when the row is missing or archived", async () => {
    const { database } = recordUpdate(null);

    await expect(setPreset(database)).rejects.toBeInstanceOf(
      RoleAssessmentNotFoundError,
    );
  });

  test("refuses a member who isn't a manager, before any write", async () => {
    assertOrganizationRoleMock.mockRejectedValue(
      new OrganizationRoleRequiredError(),
    );
    const { database, queries } = recordUpdate(buildRoleAssessmentRow());

    await expect(setPreset(database)).rejects.toBeInstanceOf(
      OrganizationRoleRequiredError,
    );
    expect(queries()).toEqual([]);
  });
});
