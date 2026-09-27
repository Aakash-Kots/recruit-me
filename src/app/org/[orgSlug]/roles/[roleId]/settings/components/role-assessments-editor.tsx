"use client";

import type { Icon } from "@phosphor-icons/react";
import { ArrowDown, ArrowUp, ClipboardText, Plus, Trash, Warning } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspaceRoleAssessmentOrder } from "@/app/org/[orgSlug]/actions";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_STATUS_TONES,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentsEditableProps = {
  canEdit: true;
  orgSlug: string;
  organizationId: string;
  roleId: string;
  /** The role's active assessments in its order. */
  roleAssessments: RoleAssessmentSummary[];
  /** Non-archived briefs the role does not give out. */
  availableBriefs: AssessmentBriefSummary[];
};

type RoleAssessmentsReadOnlyProps = {
  canEdit: false;
  orgSlug: string;
  roleAssessments: RoleAssessmentSummary[];
};

type RoleAssessmentsEditorProps =
  | RoleAssessmentsEditableProps
  | RoleAssessmentsReadOnlyProps;

type RoleAssessmentRowSummaryProps = {
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  position: number;
};

type RoleAssessmentRowFieldsProps = RoleAssessmentRowSummaryProps & {
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type RowIconButtonProps = {
  label: string;
  icon: Icon;
  isDisabled: boolean;
  onClick: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label doubles as the tooltip, so sighted and screen-reader users are told
// the same thing about a button that has no visible text.
function RowIconButton({
  label,
  icon: IconComponent,
  isDisabled,
  onClick,
}: RowIconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={isDisabled}
          className="cursor-pointer"
          onClick={onClick}
        >
          <IconComponent aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// A brief archived after it was added stays on the role until removed, so its
// status is called out: it shows in the grid but can no longer be sent.
function RoleAssessmentRowSummary({
  orgSlug,
  roleAssessment,
  position,
}: RoleAssessmentRowSummaryProps) {
  const { brief } = roleAssessment;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="text-muted-foreground w-5 shrink-0 text-right font-mono text-xs">
        {position}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={buildOrgBriefRoute({ slug: orgSlug, briefId: brief.id })}
            className="focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px]"
          >
            {brief.title}
          </Link>
          {brief.status === AssessmentBriefStatus.Active ? null : (
            <StatusLabel
              tone={ASSESSMENT_BRIEF_STATUS_TONES[brief.status]}
              label={ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
            />
          )}
        </div>
        <span className="text-muted-foreground font-mono text-xs">
          {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
        </span>
      </div>
    </div>
  );
}

function RoleAssessmentRowFields({
  isFirst,
  isLast,
  isBusy,
  onMove,
  onRemove,
  ...summary
}: RoleAssessmentRowFieldsProps) {
  return (
    <ListBoxRow>
      <RoleAssessmentRowSummary {...summary} />
      <div className="flex shrink-0 items-center">
        <RowIconButton
          label="Move assessment earlier"
          icon={ArrowUp}
          isDisabled={isBusy || isFirst}
          onClick={() => onMove(-1)}
        />
        <RowIconButton
          label="Move assessment later"
          icon={ArrowDown}
          isDisabled={isBusy || isLast}
          onClick={() => onMove(1)}
        />
        <RowIconButton
          label="Remove from role"
          icon={Trash}
          isDisabled={isBusy}
          onClick={onRemove}
        />
      </div>
    </ListBoxRow>
  );
}

function RoleAssessmentsEmpty() {
  return (
    <EmptyState
      icon={ClipboardText}
      title="No assessments on this role yet"
      description="Add the assessments this role's candidates are sent. Each one becomes a card on the role page."
      placement={EmptyStatePlacement.InBox}
    />
  );
}

/** The role's assessments for someone who cannot change them. */
function RoleAssessmentsReadOnly({
  orgSlug,
  roleAssessments,
}: RoleAssessmentsReadOnlyProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Assessments"
        count={roleAssessments.length}
      />
      {roleAssessments.length === 0 ? (
        <RoleAssessmentsEmpty />
      ) : (
        <ListBoxRows>
          {roleAssessments.map((roleAssessment, index) => (
            <ListBoxRow key={roleAssessment.id}>
              <RoleAssessmentRowSummary
                orgSlug={orgSlug}
                roleAssessment={roleAssessment}
                position={index + 1}
              />
            </ListBoxRow>
          ))}
        </ListBoxRows>
      )}
      <ListBoxFooter>
        Only an owner or admin can change a role&apos;s assessments.
      </ListBoxFooter>
    </ListBox>
  );
}

// Adding goes through the dialog, which saves straight away and refreshes the
// page; the fresh list then replaces any unsaved reorder or removal here.
/** Edits the order of a role's assessments and which it keeps, saved in one go. */
function RoleAssessmentsEditable({
  orgSlug,
  organizationId,
  roleId,
  roleAssessments,
  availableBriefs,
}: RoleAssessmentsEditableProps) {
  const router = useRouter();
  const [rows, setRows] = useState<RoleAssessmentSummary[]>(roleAssessments);
  const [serverRows, setServerRows] = useState(roleAssessments);
  if (serverRows !== roleAssessments) {
    setServerRows(roleAssessments);
    setRows(roleAssessments);
  }
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isDirty =
    rows.map((row) => row.id).join() !==
    roleAssessments.map((roleAssessment) => roleAssessment.id).join();

  function handleMove(index: number, offset: number) {
    const target = index + offset;
    const moving = rows[index];
    const displaced = rows[target];
    if (!moving || !displaced) return;

    setRows(
      rows.map((row, position) => {
        if (position === index) return displaced;
        if (position === target) return moving;
        return row;
      }),
    );
  }

  async function handleSave() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspaceRoleAssessmentOrder({
        organizationId,
        roleId,
        roleAssessmentIds: rows.map((row) => row.id),
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Assessments"
        count={rows.length}
      />

      {rows.length === 0 ? (
        <RoleAssessmentsEmpty />
      ) : (
        <ListBoxRows>
          {rows.map((row, index) => (
            <RoleAssessmentRowFields
              key={row.id}
              orgSlug={orgSlug}
              roleAssessment={row}
              position={index + 1}
              isFirst={index === 0}
              isLast={index === rows.length - 1}
              isBusy={isBusy}
              onMove={(offset) => handleMove(index, offset)}
              onRemove={() => setRows(rows.filter((entry) => entry.id !== row.id))}
            />
          ))}
        </ListBoxRows>
      )}

      {errorMessage === null ? null : (
        <div className="border-border border-t p-4">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      )}

      <ListBoxFooter>
        <AddRoleAssessmentDialog
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          availableBriefs={availableBriefs}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy || isDirty}
              className="cursor-pointer"
            >
              <Plus aria-hidden />
              Add assessment
            </Button>
          }
        />
        <Button
          type="button"
          size="sm"
          disabled={isBusy || !isDirty}
          className="ml-auto cursor-pointer"
          onClick={handleSave}
        >
          {isBusy ? "Saving…" : "Save assessments"}
        </Button>
      </ListBoxFooter>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Removing one with attempts archives it rather than deleting it: those attempts
// keep their column on the role page, marked archived.
/** The assessments a role gives out, editable by a manager and read-only for everyone else. */
export function RoleAssessmentsEditor(props: RoleAssessmentsEditorProps) {
  return props.canEdit ? (
    <RoleAssessmentsEditable {...props} />
  ) : (
    <RoleAssessmentsReadOnly {...props} />
  );
}
