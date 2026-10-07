"use client";

import { useState } from "react";
import { CopilotActionCard } from "@/app/org/[orgSlug]/copilot/components/copilot-action-card";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentFormat,
  AssessmentStatus,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import type {
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentSettings,
} from "@/lib/schemas";
import type { CopilotActionViewer } from "@/lib/types/copilot";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The card states the gallery switches every fixture between. */
enum KitActionCardState {
  Pending = "pending",
  ExpiringSoon = "expiring_soon",
  Confirming = "confirming",
  Confirmed = "confirmed",
  Dismissed = "dismissed",
  Expired = "expired",
  Failed = "failed",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One kind's preview, and what confirming it would have done. */
type KitActionFixture = {
  preview: CopilotActionPreview;
  outcome: CopilotActionOutcome;
};

type ToKitActionInput = {
  fixture: KitActionFixture;
  index: number;
  state: KitActionCardState;
  /** The gallery's mount time, which every fixture's clock counts from. */
  baseTime: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOUR_MS = 60 * 60 * 1_000;

const KIT_ORG_SLUG = "kit";

const KIT_STATE_OPTIONS: readonly SegmentedControlOption<KitActionCardState>[] =
  [
    { value: KitActionCardState.Pending, label: "Pending" },
    { value: KitActionCardState.ExpiringSoon, label: "Expiring soon" },
    { value: KitActionCardState.Confirming, label: "Confirming" },
    { value: KitActionCardState.Confirmed, label: "Confirmed" },
    { value: KitActionCardState.Dismissed, label: "Dismissed" },
    { value: KitActionCardState.Expired, label: "Expired" },
    { value: KitActionCardState.Failed, label: "Failed" },
  ];

const KIT_VIEWER_OPTIONS: readonly SegmentedControlOption<CopilotThreadAccess>[] =
  [
    { value: CopilotThreadAccess.Author, label: "Author" },
    { value: CopilotThreadAccess.Reader, label: "Reader" },
  ];

const KIT_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  codeTaskType: CodeTaskType.Greenfield,
  expectedHours: 4,
  deadlineDays: 5,
  followUp: {
    enabled: true,
    windowHours: 72,
    questions: [
      {
        prompt: "Why a token bucket over a sliding window?",
        suggestedMinutes: 3,
      },
      { prompt: "What would you cut with half the time?", suggestedMinutes: 2 },
    ],
  },
};

const KIT_BRIEF_BODY = [
  "Build an HTTP rate limiter that sits in front of our public API.",
  "",
  "- Limit each API key to 100 requests a minute, with short bursts allowed.",
  "- Return 429 with a Retry-After header once a key is over.",
  "- Keep the state in Redis so several instances share it.",
  "",
  "Write it the way you would for production: tests, clear errors, and a short README.",
].join("\n");

const KIT_ACTION_FIXTURES: readonly KitActionFixture[] = [
  {
    preview: {
      kind: CopilotActionKind.SetRoleCandidateStatus,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      fromStatus: RoleCandidateStatus.Active,
      toStatus: RoleCandidateStatus.Rejected,
    },
    outcome: {
      kind: CopilotActionKind.SetRoleCandidateStatus,
      roleCandidateId: "kit-role-candidate",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.AddRoleCandidateNote,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      body: "Strong systems answer on the rate limiter: picked a token bucket, explained the Redis race and fixed it with a Lua script. Tests were thin on the burst path.",
    },
    outcome: {
      kind: CopilotActionKind.AddRoleCandidateNote,
      roleCandidateId: "kit-role-candidate",
      noteId: "kit-note",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.CreateRole,
      name: "Data Engineer",
      description:
        "Owns the warehouse pipelines and the event schema the product teams build on.",
      category: RoleCategory.Data,
      categoryGuessed: true,
    },
    outcome: { kind: CopilotActionKind.CreateRole, roleId: "kit-role" },
  },
  {
    preview: {
      kind: CopilotActionKind.ShortlistCandidate,
      candidateName: "Grace Hopper",
      roleName: "Backend Engineer",
      otherRoleCandidates: [
        { roleName: "Payments", status: RoleCandidateStatus.Rejected },
        { roleName: "Platform", status: RoleCandidateStatus.Active },
      ],
    },
    outcome: {
      kind: CopilotActionKind.ShortlistCandidate,
      roleCandidateId: "kit-role-candidate",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.IssueAssessment,
      candidateName: "Grace Hopper",
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      expectedHours: 4,
      expiresInDays: 14,
      dueInDays: 7,
      deadlineDays: 5,
      timeLimitMinutes: null,
    },
    outcome: {
      kind: CopilotActionKind.IssueAssessment,
      assessmentId: "kit-assessment",
      invitationExpiresAt: "2026-10-20T17:00:00.000Z",
      dueAt: "2026-10-13T17:00:00.000Z",
      timeZone: "America/New_York",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.UpdateRole,
      roleName: "Backend Engineer",
      name: { from: "Backend Engineer", to: "Senior Backend Engineer" },
      description: null,
      category: null,
      status: { from: RoleStatus.Open, to: RoleStatus.Closed },
    },
    outcome: { kind: CopilotActionKind.UpdateRole, roleId: "kit-role" },
  },
  {
    preview: {
      kind: CopilotActionKind.CancelAssessment,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      fromStatus: AssessmentStatus.InProgress,
      freezesRepository: true,
    },
    outcome: {
      kind: CopilotActionKind.CancelAssessment,
      assessmentId: "kit-assessment",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.CompleteAssessment,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
    },
    outcome: {
      kind: CopilotActionKind.CompleteAssessment,
      assessmentId: "kit-assessment",
      roleCandidateId: "kit-role-candidate",
    },
  },
  {
    preview: {
      kind: CopilotActionKind.AddRoleAssessment,
      roleName: "Backend Engineer",
      title: "Rate limiter",
      body: KIT_BRIEF_BODY,
      stackTags: ["Go", "Redis"],
      settings: KIT_SETTINGS,
      successCriteria: [
        {
          text: "Over-limit keys get a 429 with Retry-After",
          priority: SuccessCriterionPriority.Must,
        },
        {
          text: "Bursts are covered by tests",
          priority: SuccessCriterionPriority.Should,
        },
      ],
      templateRepositoryFullName: "acme/api-gateway-starter",
      codeTaskReference: {
        type: CodeTaskType.Greenfield,
        designPoints: ["Token bucket per key", "Atomic Redis update"],
      },
      activate: false,
    },
    outcome: {
      kind: CopilotActionKind.AddRoleAssessment,
      roleId: "kit-role",
      roleAssessmentId: "kit-role-assessment",
      status: RoleAssessmentStatus.Draft,
    },
  },
  {
    preview: {
      kind: CopilotActionKind.UpdateRoleAssessment,
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      version: 2,
      bumpsVersion: true,
      title: { from: "Rate limiter", to: "Distributed rate limiter" },
      body: {
        from: KIT_BRIEF_BODY,
        to: KIT_BRIEF_BODY.replace("100 requests", "500 requests"),
      },
      stackTags: { from: ["Go"], to: ["Go", "Redis"] },
      templateRepository: null,
      settings: {
        from: KIT_SETTINGS,
        to: {
          ...KIT_SETTINGS,
          format: AssessmentFormat.Timed,
          timeLimitMinutes: 90,
          enabledEvals: [AssessmentEval.Code, AssessmentEval.Steering],
        },
      },
      successCriteria: null,
      codeTaskReference: null,
    },
    outcome: {
      kind: CopilotActionKind.UpdateRoleAssessment,
      roleId: "kit-role",
      roleAssessmentId: "kit-role-assessment",
      version: 3,
    },
  },
  {
    preview: {
      kind: CopilotActionKind.SetRoleAssessmentStatus,
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      from: RoleAssessmentStatus.Draft,
      to: RoleAssessmentStatus.Active,
    },
    outcome: {
      kind: CopilotActionKind.SetRoleAssessmentStatus,
      roleId: "kit-role",
      roleAssessmentId: "kit-role-assessment",
      status: RoleAssessmentStatus.Active,
    },
  },
  {
    preview: {
      kind: CopilotActionKind.RemoveRoleAssessment,
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      sentCount: 3,
    },
    outcome: {
      kind: CopilotActionKind.RemoveRoleAssessment,
      roleId: "kit-role",
      roleAssessmentId: "kit-role-assessment",
      isArchived: true,
    },
  },
];

const KIT_ACTION_STATUSES: Record<KitActionCardState, CopilotActionStatus> = {
  [KitActionCardState.Pending]: CopilotActionStatus.Pending,
  [KitActionCardState.ExpiringSoon]: CopilotActionStatus.Pending,
  [KitActionCardState.Confirming]: CopilotActionStatus.Pending,
  [KitActionCardState.Confirmed]: CopilotActionStatus.Confirmed,
  [KitActionCardState.Dismissed]: CopilotActionStatus.Dismissed,
  [KitActionCardState.Expired]: CopilotActionStatus.Pending,
  [KitActionCardState.Failed]: CopilotActionStatus.Failed,
};

// How far past proposal each state's deadline falls; an expired card is a
// pending row whose deadline has already passed.
const KIT_EXPIRES_AFTER_MS: Record<KitActionCardState, number> = {
  [KitActionCardState.Pending]: 20 * HOUR_MS,
  [KitActionCardState.ExpiringSoon]: HOUR_MS / 2,
  [KitActionCardState.Confirming]: 20 * HOUR_MS,
  [KitActionCardState.Confirmed]: 20 * HOUR_MS,
  [KitActionCardState.Dismissed]: 20 * HOUR_MS,
  [KitActionCardState.Expired]: -HOUR_MS,
  [KitActionCardState.Failed]: 20 * HOUR_MS,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One fixture as the card would receive it in the given state. */
function toKitAction({
  fixture,
  index,
  state,
  baseTime,
}: ToKitActionInput): CopilotActionView {
  const isDecided =
    state === KitActionCardState.Confirmed ||
    state === KitActionCardState.Dismissed ||
    state === KitActionCardState.Failed;
  return {
    id: `kit-action-${index}`,
    callId: `kit-call-${index}`,
    status: KIT_ACTION_STATUSES[state],
    preview: fixture.preview,
    outcome: state === KitActionCardState.Confirmed ? fixture.outcome : null,
    errorMessage:
      state === KitActionCardState.Failed
        ? "The record changed after this was proposed."
        : null,
    proposedAt: new Date(baseTime - HOUR_MS),
    expiresAt: new Date(baseTime + KIT_EXPIRES_AFTER_MS[state]),
    decidedAt: isDecided ? new Date(baseTime) : null,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every copilot action kind's card, switched between its states and between author and reader. */
export function KitCopilotActionsSection() {
  const [state, setState] = useState(KitActionCardState.Pending);
  const [access, setAccess] = useState(CopilotThreadAccess.Author);
  const [baseTime] = useState(() => Date.now());
  const actions = KIT_ACTION_FIXTURES.map((fixture, index) =>
    toKitAction({ fixture, index, state, baseTime }),
  );
  const viewer: CopilotActionViewer =
    access === CopilotThreadAccess.Author
      ? {
          access,
          orgSlug: KIT_ORG_SLUG,
          actionDecisions:
            state === KitActionCardState.Confirming
              ? Object.fromEntries(
                  actions.map((action) => [
                    action.id,
                    CopilotActionDecision.Confirm,
                  ]),
                )
              : {},
          onDecide: () => undefined,
          onAskAgain: () => undefined,
        }
      : { access, orgSlug: KIT_ORG_SLUG, authorName: "Grace Hopper" };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="Card state"
          value={state}
          onValueChange={setState}
          options={KIT_STATE_OPTIONS}
        />
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="Viewer"
          value={access}
          onValueChange={setAccess}
          options={KIT_VIEWER_OPTIONS}
        />
      </div>
      <div className="grid max-w-2xl gap-3">
        {actions.map((action) => (
          <CopilotActionCard key={action.id} action={action} viewer={viewer} />
        ))}
      </div>
    </div>
  );
}
