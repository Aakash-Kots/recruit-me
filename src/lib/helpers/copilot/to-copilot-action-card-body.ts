import {
  ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { COPILOT_ACTION_CARD_GROUPED_MIN_ROWS } from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import {
  ROLE_CATEGORY_LABELS,
  ROLE_STATUS_LABELS,
} from "@/lib/constants/roles";
import { SUCCESS_CRITERION_PRIORITY_LABELS } from "@/lib/constants/success-criteria";
import {
  AssessmentStatus,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CopilotActionCardBlockKind,
  CopilotActionCardLayout,
  CopilotActionCardRowKind,
  CopilotActionCardSection,
  CopilotActionCardValueKind,
  CopilotActionKind,
  CopilotActionListItemChange,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { describeCodeTaskReference } from "@/lib/helpers/assessments/describe-code-task-reference";
import { isAssessmentScreenRecorded } from "@/lib/helpers/assessments/is-assessment-screen-recorded";
import { listAssessmentSettingRows } from "@/lib/helpers/assessments/list-assessment-setting-rows";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type {
  CopilotActionCardBlock,
  CopilotActionCardBody,
  CopilotActionCardRow,
  CopilotActionCardValue,
  CopilotActionListItem,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCopilotActionCardBodyInput = {
  action: CopilotActionView;
  viewerAccess: CopilotThreadAccess;
  /** The reader's zone, or null before mount, when an outcome's own zone stands in. */
  timeZone: string | null;
};

/** What one kind puts on its card, before the card picks a layout for it. */
type CardBodyParts = Omit<CopilotActionCardBody, "layout">;

type SettingsChange = Pick<CardBodyParts, "rows" | "unchangedSettings">;

type ToListChangeItemsInput = {
  from: CopilotActionListItem[];
  to: CopilotActionListItem[];
};

type IssueAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.IssueAssessment }
>;

type AddRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.AddRoleAssessment }
>;

type UpdateRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

type ToIssueAssessmentRowsInput = ToCopilotActionCardBodyInput & {
  preview: IssueAssessmentPreview;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_CARD_BODY_PARTS: CardBodyParts = {
  rows: [],
  unchangedSettings: [],
  block: null,
  notes: [],
};

const ISSUE_ASSESSMENT_NOTE =
  "No email is sent; share the link from the candidate page.";

const SCREEN_RECORDED_NOTE =
  "Timed code assessments record the candidate's screen and audio.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A text value, or a muted placeholder when there is nothing to show. */
function toTextValue(
  text: string | null,
  placeholder: string,
): CopilotActionCardValue {
  return text === null || text === ""
    ? { kind: CopilotActionCardValueKind.Muted, text: placeholder }
    : { kind: CopilotActionCardValueKind.Text, text, note: null };
}

/** A status the change leaves and the one it sets, as badges. */
function toStatusRow(from: string, to: string): CopilotActionCardRow {
  return {
    kind: CopilotActionCardRowKind.Change,
    label: "Status",
    section: CopilotActionCardSection.Basics,
    from: { kind: CopilotActionCardValueKind.Status, label: from },
    to: { kind: CopilotActionCardValueKind.Status, label: to },
  };
}

/** Success criteria as list items, each with its priority. */
function toCriterionItems(
  criteria: RoleAssessmentSuccessCriterion[],
): CopilotActionListItem[] {
  return criteria.map((criterion) => ({
    text: criterion.text,
    note: SUCCESS_CRITERION_PRIORITY_LABELS[criterion.priority],
    change: CopilotActionListItemChange.Kept,
  }));
}

/** Follow-up questions as list items, each with its suggested minutes. */
function toQuestionItems(
  questions: RoleAssessmentFollowUpQuestion[],
): CopilotActionListItem[] {
  return questions.map((question) => ({
    text: question.prompt,
    note: `~${question.suggestedMinutes} min`,
    change: CopilotActionListItemChange.Kept,
  }));
}

// Items match on text and note, so a reworded item or a new priority reads as
// one dropped and one added.
/** The new list in order, each item kept or added, then the items it drops. */
function toListChangeItems({
  from,
  to,
}: ToListChangeItemsInput): CopilotActionListItem[] {
  const toKey = (item: CopilotActionListItem) =>
    `${item.text}\u0000${item.note ?? ""}`;
  const fromKeys = new Set(from.map(toKey));
  const toKeys = new Set(to.map(toKey));
  return [
    ...to.map((item) => ({
      ...item,
      change: fromKeys.has(toKey(item))
        ? CopilotActionListItemChange.Kept
        : CopilotActionListItemChange.Added,
    })),
    ...from
      .filter((item) => !toKeys.has(toKey(item)))
      .map((item) => ({
        ...item,
        change: CopilotActionListItemChange.Removed,
      })),
  ];
}

// Both sides list the same settings in the same order, so rows pair by position;
// a format switch renames the time row, so the old value keeps its old label.
/** The settings an edit changes, one row each, and the labels of those it leaves alone. */
function toSettingsChange(
  from: RoleAssessmentSettings,
  to: RoleAssessmentSettings,
): SettingsChange {
  const fromRows = listAssessmentSettingRows(from);
  const pairs = listAssessmentSettingRows(to).map((toRow, index) => ({
    fromRow: fromRows[index],
    toRow,
  }));
  const isUnchanged = ({ fromRow, toRow }: (typeof pairs)[number]) =>
    fromRow?.label === toRow.label && fromRow.value === toRow.value;
  return {
    rows: pairs
      .filter((pair) => !isUnchanged(pair))
      .map(
        ({ fromRow, toRow }): CopilotActionCardRow => ({
          kind: CopilotActionCardRowKind.Change,
          label: toRow.label,
          section: CopilotActionCardSection.Setup,
          from: toTextValue(
            fromRow === undefined || fromRow.label === toRow.label
              ? (fromRow?.value ?? null)
              : `${fromRow.label}: ${fromRow.value}`,
            "None",
          ),
          to: toTextValue(toRow.value, "None"),
        }),
      ),
    unchangedSettings: pairs
      .filter(isUnchanged)
      .map(({ toRow }) => toRow.label),
  };
}

/** The follow-up questions an edit adds, keeps and drops; null when they stay or the follow-up is off. */
function toQuestionsChangeRow(
  from: RoleAssessmentSettings,
  to: RoleAssessmentSettings,
): CopilotActionCardRow | null {
  if (!to.followUp.enabled) return null;
  const fromQuestions = from.followUp.enabled ? from.followUp.questions : [];
  if (areFollowUpQuestionsEqual(fromQuestions, to.followUp.questions)) {
    return null;
  }
  return {
    kind: CopilotActionCardRowKind.Value,
    label: "Questions",
    section: CopilotActionCardSection.Setup,
    value: {
      kind: CopilotActionCardValueKind.List,
      items: toListChangeItems({
        from: toQuestionItems(fromQuestions),
        to: toQuestionItems(to.followUp.questions),
      }),
    },
  };
}

// Deadlines read as relative to the confirm until one happens, then as the
// instants the confirm actually set.
/** When an issued assessment is due and when its invitation lapses. */
function toIssueAssessmentRows({
  action,
  preview,
  viewerAccess,
  timeZone,
}: ToIssueAssessmentRowsInput): CopilotActionCardRow[] {
  const issued =
    action.outcome?.kind === CopilotActionKind.IssueAssessment
      ? action.outcome
      : null;
  const confirmWhen =
    viewerAccess === CopilotThreadAccess.Author
      ? "after you confirm"
      : "after confirmation";
  const due: CopilotActionCardValue =
    issued !== null && issued.dueAt !== null
      ? toTextValue(
          formatDateTime({
            value: new Date(issued.dueAt),
            timeZone: timeZone ?? issued.timeZone,
          }),
          "None",
        )
      : preview.timeLimitMinutes !== null
        ? {
            kind: CopilotActionCardValueKind.Text,
            text: "No due date",
            note: `${pluralize(preview.timeLimitMinutes, "minute")} from when they press Start`,
          }
        : preview.dueInDays === null
          ? {
              kind: CopilotActionCardValueKind.Text,
              text: `${pluralize(preview.deadlineDays, "day")} after they accept`,
              note: "assessment default",
            }
          : toTextValue(
              `${pluralize(preview.dueInDays, "day")} ${confirmWhen}`,
              "None",
            );
  const invitation =
    issued === null
      ? `Expires ${pluralize(preview.expiresInDays, "day")} ${confirmWhen}`
      : `Expires ${formatDateTime({
          value: new Date(issued.invitationExpiresAt),
          timeZone: timeZone ?? issued.timeZone,
        })}`;
  return [
    {
      kind: CopilotActionCardRowKind.Value,
      label: "Due",
      section: CopilotActionCardSection.Basics,
      value: due,
    },
    {
      kind: CopilotActionCardRowKind.Value,
      label: "Invitation",
      section: CopilotActionCardSection.Basics,
      value: toTextValue(invitation, "None"),
    },
  ];
}

/** A new assessment's every field as a row, its brief in full, and whether it records. */
function toAddRoleAssessmentParts(
  preview: AddRoleAssessmentPreview,
): CardBodyParts {
  const { settings } = preview;
  const rows: CopilotActionCardRow[] = [
    ...(settings.codeTaskType !== null &&
    settings.codeTaskType !== CodeTaskType.General
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Task",
            section: CopilotActionCardSection.Basics,
            value: toTextValue(
              CODE_TASK_TYPE_POLICIES[settings.codeTaskType].label,
              "General",
            ),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.templateRepositoryFullName !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Starts from",
            section: CopilotActionCardSection.Basics,
            value: toTextValue(
              preview.templateRepositoryFullName,
              "A blank repository",
            ),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.stackTags.length > 0
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Stack",
            section: CopilotActionCardSection.Basics,
            value: toTextValue(preview.stackTags.join(", "), "None"),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...listAssessmentSettingRows(settings).map(
      (row): CopilotActionCardRow => ({
        kind: CopilotActionCardRowKind.Value,
        label: row.label,
        section: CopilotActionCardSection.Setup,
        value: toTextValue(row.value, "None"),
      }),
    ),
    ...(settings.followUp.enabled && settings.followUp.questions.length > 0
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Questions",
            section: CopilotActionCardSection.Setup,
            value: {
              kind: CopilotActionCardValueKind.List,
              items: toQuestionItems(settings.followUp.questions),
            },
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.successCriteria.length > 0
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Criteria",
            section: CopilotActionCardSection.Grading,
            value: {
              kind: CopilotActionCardValueKind.List,
              items: toCriterionItems(preview.successCriteria),
            },
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.codeTaskReference !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Reference",
            section: CopilotActionCardSection.Grading,
            value: {
              kind: CopilotActionCardValueKind.Text,
              text: describeCodeTaskReference(preview.codeTaskReference),
              note: "grader only",
            },
          } satisfies CopilotActionCardRow,
        ]
      : []),
  ];
  return {
    rows,
    unchangedSettings: [],
    block: { kind: CopilotActionCardBlockKind.Brief, body: preview.body },
    notes: isAssessmentScreenRecorded(settings) ? [SCREEN_RECORDED_NOTE] : [],
  };
}

/** An assessment edit's changed fields as rows, its brief as a diff, and what sent copies keep. */
function toUpdateRoleAssessmentParts(
  preview: UpdateRoleAssessmentPreview,
): CardBodyParts {
  const { settings } = preview;
  const settingsChange: SettingsChange =
    settings === null
      ? { rows: [], unchangedSettings: [] }
      : toSettingsChange(settings.from, settings.to);
  const questionsRow =
    settings === null ? null : toQuestionsChangeRow(settings.from, settings.to);
  const rows: CopilotActionCardRow[] = [
    ...(preview.bumpsVersion
      ? [
          {
            kind: CopilotActionCardRowKind.Change,
            label: "Version",
            section: CopilotActionCardSection.Basics,
            from: toTextValue(`v${preview.version}`, "None"),
            to: toTextValue(`v${preview.version + 1}`, "None"),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.title !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Change,
            label: "Title",
            section: CopilotActionCardSection.Basics,
            from: toTextValue(preview.title.from, "None"),
            to: toTextValue(preview.title.to, "None"),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.templateRepository !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Change,
            label: "Starts from",
            section: CopilotActionCardSection.Basics,
            from: toTextValue(
              preview.templateRepository.from,
              "A blank repository",
            ),
            to: toTextValue(
              preview.templateRepository.to,
              "A blank repository",
            ),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.stackTags !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Change,
            label: "Stack",
            section: CopilotActionCardSection.Basics,
            from: toTextValue(preview.stackTags.from.join(", "), "None"),
            to: toTextValue(preview.stackTags.to.join(", "), "None"),
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...settingsChange.rows,
    ...(questionsRow === null ? [] : [questionsRow]),
    ...(preview.successCriteria !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Value,
            label: "Criteria",
            section: CopilotActionCardSection.Grading,
            value: {
              kind: CopilotActionCardValueKind.List,
              items: toListChangeItems({
                from: toCriterionItems(preview.successCriteria.from),
                to: toCriterionItems(preview.successCriteria.to),
              }),
            },
          } satisfies CopilotActionCardRow,
        ]
      : []),
    ...(preview.codeTaskReference !== null
      ? [
          {
            kind: CopilotActionCardRowKind.Change,
            label: "Reference",
            section: CopilotActionCardSection.Grading,
            from: toTextValue(
              preview.codeTaskReference.from === null
                ? null
                : describeCodeTaskReference(preview.codeTaskReference.from),
              "None",
            ),
            to: toTextValue(
              preview.codeTaskReference.to === null
                ? null
                : describeCodeTaskReference(preview.codeTaskReference.to),
              "None",
            ),
          } satisfies CopilotActionCardRow,
        ]
      : []),
  ];
  const sentNote = preview.bumpsVersion
    ? [
        `Sent assessments keep v${preview.version} and the settings they went out with.`,
      ]
    : settings !== null
      ? ["Assessments already sent keep the settings they went out with."]
      : [];
  const startsRecording =
    settings !== null &&
    isAssessmentScreenRecorded(settings.to) &&
    !isAssessmentScreenRecorded(settings.from);
  return {
    rows,
    unchangedSettings: settingsChange.unchangedSettings,
    block:
      preview.body === null
        ? null
        : {
            kind: CopilotActionCardBlockKind.BriefDiff,
            from: preview.body.from,
            to: preview.body.to,
          },
    notes: [...sentNote, ...(startsRecording ? [SCREEN_RECORDED_NOTE] : [])],
  };
}

/** The rows, prose and side effects one kind puts on its card. */
function toCardBodyParts(input: ToCopilotActionCardBodyInput): CardBodyParts {
  const { preview } = input.action;
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: [
          toStatusRow(
            ROLE_CANDIDATE_STATUS_LABELS[preview.fromStatus],
            ROLE_CANDIDATE_STATUS_LABELS[preview.toStatus],
          ),
        ],
      };
    case CopilotActionKind.AddRoleCandidateNote:
      return {
        ...NO_CARD_BODY_PARTS,
        block: { kind: CopilotActionCardBlockKind.Note, body: preview.body },
      };
    case CopilotActionKind.CreateRole:
      return {
        ...NO_CARD_BODY_PARTS,
        rows:
          preview.description === null
            ? []
            : [
                {
                  kind: CopilotActionCardRowKind.Value,
                  label: "Description",
                  section: CopilotActionCardSection.Basics,
                  value: toTextValue(preview.description, "None"),
                },
              ],
      };
    case CopilotActionKind.IssueAssessment:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: toIssueAssessmentRows({ ...input, preview }),
        notes: [ISSUE_ASSESSMENT_NOTE],
      };
    case CopilotActionKind.UpdateRole:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: [
          ...(preview.name !== null
            ? [
                {
                  kind: CopilotActionCardRowKind.Change,
                  label: "Name",
                  section: CopilotActionCardSection.Basics,
                  from: toTextValue(preview.name.from, "None"),
                  to: toTextValue(preview.name.to, "None"),
                } satisfies CopilotActionCardRow,
              ]
            : []),
          ...(preview.description !== null
            ? [
                {
                  kind: CopilotActionCardRowKind.Change,
                  label: "Description",
                  section: CopilotActionCardSection.Basics,
                  from: toTextValue(preview.description.from, "None"),
                  to: toTextValue(preview.description.to, "Cleared"),
                } satisfies CopilotActionCardRow,
              ]
            : []),
          ...(preview.category !== null
            ? [
                {
                  kind: CopilotActionCardRowKind.Change,
                  label: "Category",
                  section: CopilotActionCardSection.Basics,
                  from: toTextValue(
                    ROLE_CATEGORY_LABELS[preview.category.from],
                    "None",
                  ),
                  to: toTextValue(
                    ROLE_CATEGORY_LABELS[preview.category.to],
                    "None",
                  ),
                } satisfies CopilotActionCardRow,
              ]
            : []),
          ...(preview.status !== null
            ? [
                toStatusRow(
                  ROLE_STATUS_LABELS[preview.status.from],
                  ROLE_STATUS_LABELS[preview.status.to],
                ),
              ]
            : []),
        ],
      };
    case CopilotActionKind.CancelAssessment:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: [
          toStatusRow(
            ASSESSMENT_STATUS_LABELS[preview.fromStatus],
            ASSESSMENT_STATUS_LABELS[AssessmentStatus.Cancelled],
          ),
        ],
        notes: !preview.freezesRepository
          ? []
          : preview.fromStatus === AssessmentStatus.Ready
            ? [
                "Freezes the repository before they start, so they keep read access only.",
              ]
            : ["Freezes the repository, so they can no longer push."],
      };
    case CopilotActionKind.CompleteAssessment:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: [
          toStatusRow(
            ASSESSMENT_STATUS_LABELS[AssessmentStatus.Submitted],
            ASSESSMENT_STATUS_LABELS[AssessmentStatus.Completed],
          ),
        ],
      };
    case CopilotActionKind.AddRoleAssessment:
      return toAddRoleAssessmentParts(preview);
    case CopilotActionKind.UpdateRoleAssessment:
      return toUpdateRoleAssessmentParts(preview);
    case CopilotActionKind.SetRoleAssessmentStatus:
      return {
        ...NO_CARD_BODY_PARTS,
        rows: [
          toStatusRow(
            ROLE_ASSESSMENT_STATUS_LABELS[preview.from],
            ROLE_ASSESSMENT_STATUS_LABELS[preview.to],
          ),
        ],
        notes:
          preview.to === RoleAssessmentStatus.Active
            ? [
                `${preview.roleName} can send it to candidates once it is published.`,
              ]
            : [],
      };
    case CopilotActionKind.ShortlistCandidate:
    case CopilotActionKind.RemoveRoleAssessment:
      return NO_CARD_BODY_PARTS;
  }
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Built from the server-written preview alone, so every row is the change Confirm
// runs. A long card spanning several sections groups by section; the rest stay one table.
/** What an action card shows between its headline and its buttons, and how it lays it out. */
export function toCopilotActionCardBody(
  input: ToCopilotActionCardBodyInput,
): CopilotActionCardBody {
  const parts = toCardBodyParts(input);
  const hasBriefSection =
    parts.block !== null &&
    parts.block.kind !== CopilotActionCardBlockKind.Note;
  const sections = new Set([
    ...parts.rows.map((row) => row.section),
    ...(hasBriefSection ? [CopilotActionCardSection.Brief] : []),
  ]);
  return {
    ...parts,
    layout:
      parts.rows.length >= COPILOT_ACTION_CARD_GROUPED_MIN_ROWS &&
      sections.size > 1
        ? CopilotActionCardLayout.Grouped
        : CopilotActionCardLayout.Table,
  };
}
