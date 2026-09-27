"use client";

import type { Icon } from "@phosphor-icons/react";
import { ArrowDown, ArrowUp, ClipboardText, Trash, Warning } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspaceRoleBriefs } from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_STATUS_TONES,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { describeBriefTimeBudget } from "@/lib/helpers/assessments/describe-brief-meta";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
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

type RoleBriefsEditableProps = {
  canEdit: true;
  orgSlug: string;
  organizationId: string;
  roleId: string;
  /** The role's briefs in its order. */
  briefs: AssessmentBriefSummary[];
  /** Non-archived briefs not on the role yet. */
  availableBriefs: AssessmentBriefSummary[];
};

type RoleBriefsReadOnlyProps = {
  canEdit: false;
  orgSlug: string;
  briefs: AssessmentBriefSummary[];
};

type RoleBriefsEditorProps = RoleBriefsEditableProps | RoleBriefsReadOnlyProps;

type RoleBriefSummaryProps = {
  orgSlug: string;
  brief: AssessmentBriefSummary;
  position: number;
};

type RoleBriefRowFieldsProps = RoleBriefSummaryProps & {
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type BriefIconButtonProps = {
  label: string;
  icon: Icon;
  isDisabled: boolean;
  onClick: () => void;
};

type AddBriefSelectProps = {
  briefs: AssessmentBriefSummary[];
  isBusy: boolean;
  onAdd: (brief: AssessmentBriefSummary) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label doubles as the tooltip, so sighted and screen-reader users are told
// the same thing about a button that has no visible text.
function BriefIconButton({
  label,
  icon: IconComponent,
  isDisabled,
  onClick,
}: BriefIconButtonProps) {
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
function RoleBriefSummary({ orgSlug, brief, position }: RoleBriefSummaryProps) {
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
          {describeBriefTimeBudget(brief).join(" · ")}
        </span>
      </div>
    </div>
  );
}

function RoleBriefRowFields({
  isFirst,
  isLast,
  isBusy,
  onMove,
  onRemove,
  ...summary
}: RoleBriefRowFieldsProps) {
  return (
    <ListBoxRow>
      <RoleBriefSummary {...summary} />
      <div className="flex shrink-0 items-center">
        <BriefIconButton
          label="Move brief earlier"
          icon={ArrowUp}
          isDisabled={isBusy || isFirst}
          onClick={() => onMove(-1)}
        />
        <BriefIconButton
          label="Move brief later"
          icon={ArrowDown}
          isDisabled={isBusy || isLast}
          onClick={() => onMove(1)}
        />
        <BriefIconButton
          label="Remove from role"
          icon={Trash}
          isDisabled={isBusy}
          onClick={onRemove}
        />
      </div>
    </ListBoxRow>
  );
}

// Held at no value so the placeholder returns after every pick, ready for the next.
function AddBriefSelect({ briefs, isBusy, onAdd }: AddBriefSelectProps) {
  return (
    <Select
      value=""
      disabled={isBusy || briefs.length === 0}
      onValueChange={(briefId) => {
        const brief = briefs.find((entry) => entry.id === briefId);
        if (brief) onAdd(brief);
      }}
    >
      <SelectTrigger className="w-56 cursor-pointer" size="sm">
        <SelectValue
          placeholder={briefs.length === 0 ? "No other briefs" : "Add a brief"}
        />
      </SelectTrigger>
      <SelectContent>
        {briefs.map((brief) => (
          <SelectItem key={brief.id} value={brief.id} className="cursor-pointer">
            {brief.status === AssessmentBriefStatus.Draft
              ? `${brief.title} (${ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]})`
              : brief.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RoleBriefsEmpty() {
  return (
    <EmptyState
      icon={ClipboardText}
      title="No briefs on this role yet"
      description="Add the briefs this role's candidates are assessed with. Each one becomes a card on the role page."
      placement={EmptyStatePlacement.InBox}
    />
  );
}

/** The role's briefs for someone who cannot change them. */
function RoleBriefsReadOnly({ orgSlug, briefs }: RoleBriefsReadOnlyProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Assessments"
        count={briefs.length}
      />
      {briefs.length === 0 ? (
        <RoleBriefsEmpty />
      ) : (
        <ListBoxRows>
          {briefs.map((brief, index) => (
            <ListBoxRow key={brief.id}>
              <RoleBriefSummary orgSlug={orgSlug} brief={brief} position={index + 1} />
            </ListBoxRow>
          ))}
        </ListBoxRows>
      )}
      <ListBoxFooter>Only an owner or admin can change a role&apos;s briefs.</ListBoxFooter>
    </ListBox>
  );
}

/** Edits the whole ordered list of a role's briefs, saved in one go. */
function RoleBriefsEditable({
  orgSlug,
  organizationId,
  roleId,
  briefs,
  availableBriefs,
}: RoleBriefsEditableProps) {
  const router = useRouter();
  const [rows, setRows] = useState<AssessmentBriefSummary[]>(briefs);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // A brief removed in this edit can be put straight back unless it has been
  // archived since: the server refuses to add an archived brief.
  const rowIds = new Set(rows.map((row) => row.id));
  const addable = [...briefs, ...availableBriefs].filter(
    (brief) =>
      !rowIds.has(brief.id) && brief.status !== AssessmentBriefStatus.Archived,
  );
  const isDirty =
    rows.map((row) => row.id).join() !== briefs.map((brief) => brief.id).join();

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
      const result = await saveWorkspaceRoleBriefs({
        organizationId,
        roleId,
        briefIds: rows.map((row) => row.id),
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
        <RoleBriefsEmpty />
      ) : (
        <ListBoxRows>
          {rows.map((row, index) => (
            <RoleBriefRowFields
              key={row.id}
              orgSlug={orgSlug}
              brief={row}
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
        <AddBriefSelect
          briefs={addable}
          isBusy={isBusy}
          onAdd={(brief) => setRows([...rows, brief])}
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

// Removing a brief only takes it off the role: assessments already sent with it
// keep their column on the role page, marked as no longer on the role.
/** The briefs a role assesses with, editable by a manager and read-only for everyone else. */
export function RoleBriefsEditor(props: RoleBriefsEditorProps) {
  return props.canEdit ? (
    <RoleBriefsEditable {...props} />
  ) : (
    <RoleBriefsReadOnly {...props} />
  );
}
