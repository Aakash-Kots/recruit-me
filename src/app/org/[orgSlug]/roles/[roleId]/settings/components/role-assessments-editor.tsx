"use client";

import type { Icon } from "@phosphor-icons/react";
import { ArrowDown, ArrowUp, ClipboardText, Plus, Trash } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { saveWorkspaceRoleAssessmentOrder } from "@/app/org/[orgSlug]/actions";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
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
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type RowIconButtonProps = {
  label: string;
  icon: Icon;
  isDisabled: boolean;
  onClick: () => void;
};

type RemoveRoleAssessmentDialogProps = {
  /** The assessment awaiting confirmation, or null when the dialog is closed. */
  roleAssessment: RoleAssessmentSummary | null;
  onCancel: () => void;
  onConfirm: (roleAssessment: RoleAssessmentSummary) => void;
};

type SwapRoleAssessmentsInput = {
  rows: RoleAssessmentSummary[];
  index: number;
  offset: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The rows with the one at `index` swapped with its neighbour `offset` away, or unchanged at an edge. */
function swapRoleAssessments({
  rows,
  index,
  offset,
}: SwapRoleAssessmentsInput): RoleAssessmentSummary[] {
  const target = index + offset;
  const moving = rows[index];
  const displaced = rows[target];
  if (!moving || !displaced) return rows;

  return rows.map((row, position) => {
    if (position === index) return displaced;
    if (position === target) return moving;
    return row;
  });
}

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

// A draft is called out: it shows on the role page but can't be sent until published.
function RoleAssessmentRowSummary({
  orgSlug,
  roleAssessment,
  position,
}: RoleAssessmentRowSummaryProps) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="text-muted-foreground w-5 shrink-0 text-right font-mono text-xs">
        {position}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={buildOrgRoleAssessmentRoute({
              slug: orgSlug,
              roleId: roleAssessment.roleId,
              roleAssessmentId: roleAssessment.id,
            })}
            className="focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px]"
          >
            {roleAssessment.title}
          </Link>
          {roleAssessment.status === RoleAssessmentStatus.Active ? null : (
            <StatusLabel
              tone={ROLE_ASSESSMENT_STATUS_TONES[roleAssessment.status]}
              label={ROLE_ASSESSMENT_STATUS_LABELS[roleAssessment.status]}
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
          isDisabled={isFirst}
          onClick={() => onMove(-1)}
        />
        <RowIconButton
          label="Move assessment later"
          icon={ArrowDown}
          isDisabled={isLast}
          onClick={() => onMove(1)}
        />
        <RowIconButton
          label="Remove from role"
          icon={Trash}
          isDisabled={false}
          onClick={onRemove}
        />
      </div>
    </ListBoxRow>
  );
}

// Taking one off can't be undone from here: one that was never sent is deleted
// along with its brief, so the removal is confirmed first.
function RemoveRoleAssessmentDialog({
  roleAssessment,
  onCancel,
  onConfirm,
}: RemoveRoleAssessmentDialogProps) {
  return (
    <AlertDialog
      open={roleAssessment !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Remove {roleAssessment?.title ?? "this assessment"}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            If anyone has been sent it, it is archived and their attempts keep
            their column on the role page. Otherwise it is deleted, brief and
            all.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="cursor-pointer"
            onClick={() => {
              if (roleAssessment !== null) onConfirm(roleAssessment);
            }}
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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

// Each move or removal saves the whole new order at once; adding goes through
// the dialog, which saves straight away and refreshes the page.
/** Edits the order of a role's assessments and which it keeps, saving each change as it is made. */
function RoleAssessmentsEditable({
  orgSlug,
  organizationId,
  roleId,
  roleAssessments,
}: RoleAssessmentsEditableProps) {
  const { state: rows, commit, isPending } = useOptimisticAction(roleAssessments);
  const [pendingRemoval, setPendingRemoval] =
    useState<RoleAssessmentSummary | null>(null);

  function saveRows(nextRows: RoleAssessmentSummary[]) {
    commit({
      apply: () => nextRows,
      action: () =>
        saveWorkspaceRoleAssessmentOrder({
          organizationId,
          roleId,
          roleAssessmentIds: nextRows.map((row) => row.id),
        }),
    });
  }

  function handleConfirmRemoval(removed: RoleAssessmentSummary) {
    setPendingRemoval(null);
    saveRows(rows.filter((row) => row.id !== removed.id));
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
              onMove={(offset) =>
                saveRows(swapRoleAssessments({ rows, index, offset }))
              }
              onRemove={() => setPendingRemoval(row)}
            />
          ))}
        </ListBoxRows>
      )}

      <RemoveRoleAssessmentDialog
        roleAssessment={pendingRemoval}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={handleConfirmRemoval}
      />

      <ListBoxFooter>
        <AddRoleAssessmentDialog
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
            >
              <Plus aria-hidden />
              Add assessment
            </Button>
          }
        />
        {isPending ? (
          <span className="text-muted-foreground ml-auto text-sm">Saving…</span>
        ) : null}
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
