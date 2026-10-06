import { beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import {
  AssessmentFormat,
  CodeTaskType,
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import {
  AssessmentKindMismatchError,
  CodeTaskTypeUnavailableError,
  RoleAssessmentNotActiveError,
} from "@/lib/errors/assessments";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const {
  assertOrganizationRoleMock,
  codeTaskTypesOnOffer,
  validateTemplateRepositoryMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  codeTaskTypesOnOffer: { types: [] as CodeTaskType[] },
  validateTemplateRepositoryMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/validate-template-repository", () => ({
  validateTemplateRepository: validateTemplateRepositoryMock,
}));
// The gate is read from NODE_ENV once at module load; a getter lets each test pick it.
vi.mock("@/lib/constants/code-task-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/constants/code-task-types")>()),
  get CODE_TASK_TYPES_AVAILABLE() {
    return codeTaskTypesOnOffer.types;
  },
}));

const { addRoleAssessment } = await import(
  "@/server/services/roles/add-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentTableState = {
  /** Rows the role lock finds: empty for a role of another workspace. */
  roleRows: unknown[];
  /** The highest non-archived position on the role, or null when it has none. */
  lastPosition: number | null;
};

type AddContent = {
  settings?: RoleAssessmentSettings;
  body?: string;
  templateRepositoryFullName?: string | null;
  successCriteria?: RoleAssessmentSuccessCriterion[];
  codeTaskReference?: CodeTaskReference | null;
  intent?: RoleAssessmentCreateIntent;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const NEW_ROW_ID = "ra_new";
const TITLE = "Untitled assessment";
const BODY = "## Context\nShip the checkout page.";
const STACK_TAGS = ["typescript", "react"];

// The follow-up setting is stored as three columns of its own.
const { followUp: DEFAULT_FOLLOW_UP, ...DEFAULT_SETTING_COLUMNS } =
  ROLE_ASSESSMENT_DEFAULT_SETTINGS;

const TIMED_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  format: AssessmentFormat.Timed,
  expectedHours: 1,
  timeLimitMinutes: 90,
  startWindowHours: 24,
};

const BUG_FIX_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  codeTaskType: CodeTaskType.BugFix,
};

const BUG_FIX_REFERENCE: CodeTaskReference = {
  type: CodeTaskType.BugFix,
  bugs: [
    {
      symptom: "Refunds are applied twice",
      rootCause: "The retry path skips the idempotency key",
      location: "src/refunds.ts",
      reproCommand: "",
    },
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; the one role_assessment select reads the max position.
function recordRoleAssessmentTable({
  roleRows,
  lastPosition,
}: RoleAssessmentTableState) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) {
      return query.values.map((value) => ({
        id: NEW_ROW_ID,
        status: RoleAssessmentStatus.Draft,
        stackTags: [],
        templateRepositoryFullName: null,
        version: 1,
        firstIssuedAt: null,
        updatedAt: new Date("2026-09-01T00:00:00Z"),
        ...value,
      }));
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return roleRows;
    return [{ position: lastPosition }];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function addTo(
  database: DbOrTransaction,
  {
    settings = ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    body = BODY,
    templateRepositoryFullName = null,
    successCriteria = [],
    codeTaskReference = null,
    intent = RoleAssessmentCreateIntent.SaveDraft,
  }: AddContent = {},
) {
  return addRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    title: TITLE,
    settings,
    exercises: null,
    successCriteria,
    body,
    stackTags: STACK_TAGS,
    templateRepositoryFullName,
    codeTaskReference,
    intent,
    database,
  });
}

function writesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Insert ||
      query.operation === RecordedOperation.Update,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addRoleAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
    codeTaskTypesOnOffer.types = Object.values(CodeTaskType);
  });

  test("appends a draft with its brief after the role's last assessment", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: 2,
    });

    await expect(addTo(database)).resolves.toMatchObject({
      id: NEW_ROW_ID,
      roleId: ROLE_ID,
      title: TITLE,
      status: RoleAssessmentStatus.Draft,
      settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    });

    const [insert] = writesOf(queries());
    expect(insert?.operation).toBe(RecordedOperation.Insert);
    expect(insert?.table).toBe("role_assessment");
    expect(insert?.values).toEqual([
      {
        ...DEFAULT_SETTING_COLUMNS,
        followUpEnabled: DEFAULT_FOLLOW_UP.enabled,
        followUpWindowHours: DEFAULT_FOLLOW_UP.windowHours,
        followUpQuestions: DEFAULT_FOLLOW_UP.questions,
        organizationId: "org_1",
        roleId: ROLE_ID,
        title: TITLE,
        body: BODY,
        stackTags: STACK_TAGS,
        templateRepositoryFullName: null,
        status: RoleAssessmentStatus.Draft,
        exercises: null,
        successCriteria: [],
        codeTaskReference: null,
        position: 3,
        createdByUserId: "usr_manager",
      },
    ]);
    expect(validateTemplateRepositoryMock).not.toHaveBeenCalled();
  });

  test("stores the success criteria it is added with", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });
    const successCriteria = [
      {
        text: "Checkout totals include tax.",
        priority: SuccessCriterionPriority.Must,
      },
    ];

    await addTo(database, { successCriteria });

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      successCriteria,
    });
  });

  test("publishes a written brief as it is added", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database, { intent: RoleAssessmentCreateIntent.Publish });

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      status: RoleAssessmentStatus.Active,
    });
  });

  test("refuses to publish an empty brief, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await expect(
      addTo(database, {
        body: "  ",
        intent: RoleAssessmentCreateIntent.Publish,
      }),
    ).rejects.toBeInstanceOf(RoleAssessmentNotActiveError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("still saves an empty brief as a draft", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database, { body: "" });

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      body: "",
      status: RoleAssessmentStatus.Draft,
    });
  });

  test("stores the template repository with GitHub's casing", async () => {
    validateTemplateRepositoryMock.mockResolvedValue({
      fullName: "Acme/Checkout-Starter",
    });
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database, {
      templateRepositoryFullName: "acme/checkout-starter",
    });

    expect(validateTemplateRepositoryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        templateRepositoryFullName: "acme/checkout-starter",
      }),
    );
    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      templateRepositoryFullName: "Acme/Checkout-Starter",
    });
  });

  test("puts the first assessment of a role at position 0", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database);

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({ position: 0 });
  });

  test("stores timed settings with whole hours derived from the limit", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database, { settings: TIMED_SETTINGS });

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      format: AssessmentFormat.Timed,
      expectedHours: 2,
      timeLimitMinutes: 90,
      startWindowHours: 24,
    });
  });

  test("refuses a role of another workspace", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [],
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("stores a bug fix with its task type and grader reference", async () => {
    validateTemplateRepositoryMock.mockResolvedValue({
      fullName: "acme/payments-starter",
    });
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await addTo(database, {
      settings: BUG_FIX_SETTINGS,
      templateRepositoryFullName: "acme/payments-starter",
      codeTaskReference: BUG_FIX_REFERENCE,
      intent: RoleAssessmentCreateIntent.Publish,
    });

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      codeTaskType: CodeTaskType.BugFix,
      codeTaskReference: BUG_FIX_REFERENCE,
      status: RoleAssessmentStatus.Active,
    });
  });

  test("refuses to publish a bug fix with no grader reference, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await expect(
      addTo(database, {
        settings: BUG_FIX_SETTINGS,
        templateRepositoryFullName: "acme/payments-starter",
        intent: RoleAssessmentCreateIntent.Publish,
      }),
    ).rejects.toBeInstanceOf(RoleAssessmentNotActiveError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("refuses a grader reference written for another task type", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await expect(
      addTo(database, {
        settings: {
          ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          codeTaskType: CodeTaskType.Refactor,
        },
        codeTaskReference: BUG_FIX_REFERENCE,
      }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("refuses a task type not on offer, writing nothing", async () => {
    codeTaskTypesOnOffer.types = [CodeTaskType.General];
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      lastPosition: null,
    });

    await expect(
      addTo(database, { settings: BUG_FIX_SETTINGS }),
    ).rejects.toBeInstanceOf(CodeTaskTypeUnavailableError);
    expect(writesOf(queries())).toEqual([]);
  });
});
