"use client";

import type { Icon } from "@phosphor-icons/react";
import { ArrowDown, ArrowUp, Plus, Trash, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspacePipelineStages } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  PIPELINE_STAGE_KIND_LABELS,
  PIPELINE_STAGE_MAX_COUNT,
  PIPELINE_STAGE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/pipelines";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { PipelineStageKind } from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { PipelineSettingsStage } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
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
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StageEditorProps = {
  organizationId: string;
  pipelineId: string;
  stages: PipelineSettingsStage[];
};

// `key` rather than `id`, because a stage that does not exist yet has no id and
// React still has to tell two blank rows apart.
type StageRow = {
  key: string;
  id: string | null;
  name: string;
  kind: PipelineStageKind;
  leadCount: number;
};

type StrandedStage = {
  id: string;
  name: string;
  leadCount: number;
  /** Null until the editor says where this stage's leads should go. */
  toStageId: string | null;
};

type StageRowFieldsProps = {
  row: StageRow;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  onRename: (name: string) => void;
  onChangeKind: (kind: PipelineStageKind) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type StageIconButtonProps = {
  label: string;
  icon: Icon;
  isDisabled: boolean;
  onClick: () => void;
};

type ReassignmentRowProps = {
  stranded: StrandedStage;
  targets: StageRow[];
  onChoose: (toStageId: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label doubles as the tooltip, so sighted and screen-reader users are told
// the same thing about a button that has no visible text.
function StageIconButton({
  label,
  icon: IconComponent,
  isDisabled,
  onClick,
}: StageIconButtonProps) {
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

function StageRowFields({
  row,
  position,
  isFirst,
  isLast,
  isBusy,
  onRename,
  onChangeKind,
  onMove,
  onRemove,
}: StageRowFieldsProps) {
  return (
    <ListBoxRow>
      <div className="flex w-full flex-wrap items-center gap-2 sm:flex-nowrap">
        <span className="text-muted-foreground w-5 shrink-0 text-right font-mono text-xs">
          {position}
        </span>

        <Input
          value={row.name}
          maxLength={PIPELINE_STAGE_NAME_MAX_CHARACTERS}
          placeholder="Stage name"
          aria-label="Stage name"
          disabled={isBusy}
          className="min-w-40 flex-1"
          onChange={(event) => onRename(event.target.value)}
        />

        <Select
          value={row.kind}
          disabled={isBusy}
          onValueChange={(value) => onChangeKind(value as PipelineStageKind)}
        >
          <SelectTrigger className="w-36 cursor-pointer" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.values(PipelineStageKind).map((kind) => (
              <SelectItem key={kind} value={kind} className="cursor-pointer">
                {PIPELINE_STAGE_KIND_LABELS[kind]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <span className="text-muted-foreground w-16 shrink-0 text-xs">
          {row.leadCount === 0 ? null : pluralize(row.leadCount, "lead")}
        </span>

        <div className="ml-auto flex shrink-0 items-center">
          <StageIconButton
            label="Move stage earlier"
            icon={ArrowUp}
            isDisabled={isBusy || isFirst}
            onClick={() => onMove(-1)}
          />
          <StageIconButton
            label="Move stage later"
            icon={ArrowDown}
            isDisabled={isBusy || isLast}
            onClick={() => onMove(1)}
          />
          <StageIconButton
            label="Delete stage"
            icon={Trash}
            isDisabled={isBusy}
            onClick={onRemove}
          />
        </div>
      </div>
    </ListBoxRow>
  );
}

// Nobody is deleted along with a stage, so the editor has to be told where the
// people standing in it go before the save is allowed to run.
/** Asks where one deleted stage's leads should be moved. */
function ReassignmentRow({
  stranded,
  targets,
  onChoose,
}: ReassignmentRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm">
        Move {stranded.name}&apos;s {pluralize(stranded.leadCount, "lead")} to
      </span>
      <Select
        value={stranded.toStageId ?? undefined}
        onValueChange={onChoose}
      >
        <SelectTrigger className="bg-background w-44 cursor-pointer" size="sm">
          <SelectValue placeholder="Choose a stage" />
        </SelectTrigger>
        <SelectContent>
          {targets.map((target) => (
            <SelectItem
              key={target.key}
              value={target.id ?? ""}
              className="cursor-pointer"
            >
              {target.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Edits a pipeline's whole stage list, and says where deleted stages empty into. */
export function StageEditor({
  organizationId,
  pipelineId,
  stages,
}: StageEditorProps) {
  const router = useRouter();
  const [rows, setRows] = useState<StageRow[]>(
    stages.map((stage) => ({
      key: stage.id,
      id: stage.id,
      name: stage.name,
      kind: stage.kind,
      leadCount: stage.leadCount,
    })),
  );
  const [stranded, setStranded] = useState<StrandedStage[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Only stages that already exist can receive leads: a stage created in this
  // same edit has no id to move anybody into until the save has run.
  const targets = rows.filter((row) => row.id !== null);
  const isSaveable =
    rows.length > 0 &&
    rows.every((row) => row.name.trim() !== "") &&
    stranded.every((entry) => entry.toStageId !== null);

  function handleRemove(row: StageRow) {
    setRows(rows.filter((entry) => entry.key !== row.key));
    if (row.id === null || row.leadCount === 0) return;

    setStranded([
      ...stranded,
      {
        id: row.id,
        name: row.name,
        leadCount: row.leadCount,
        toStageId: null,
      },
    ]);
  }

  function handleMove(row: StageRow, offset: number) {
    const index = rows.findIndex((entry) => entry.key === row.key);
    const target = index + offset;
    if (target < 0 || target >= rows.length) return;

    setRows(
      rows.map((entry, position) => {
        if (position === index) return rows[target] ?? entry;
        if (position === target) return row;
        return entry;
      }),
    );
  }

  async function handleSave() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspacePipelineStages({
        organizationId,
        pipelineId,
        stages: rows.map((row) => ({
          id: row.id,
          name: row.name,
          kind: row.kind,
        })),
        reassignments: stranded.flatMap((entry) =>
          entry.toStageId === null
            ? []
            : [{ fromStageId: entry.id, toStageId: entry.toStageId }],
        ),
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      setStranded([]);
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
        title="Stages"
        count={rows.length}
      />

      {stranded.length === 0 ? null : (
        <div className="border-border border-b p-4">
          <AlertBanner tone={StatusTone.Amber} icon={Warning}>
            <div className="flex flex-col gap-2">
              {stranded.map((entry) => (
                <ReassignmentRow
                  key={entry.id}
                  stranded={entry}
                  targets={targets}
                  onChoose={(toStageId) =>
                    setStranded(
                      stranded.map((candidate) =>
                        candidate.id === entry.id
                          ? { ...candidate, toStageId }
                          : candidate,
                      ),
                    )
                  }
                />
              ))}
            </div>
          </AlertBanner>
        </div>
      )}

      <ListBoxRows>
        {rows.map((row, index) => (
          <StageRowFields
            key={row.key}
            row={row}
            position={index + 1}
            isFirst={index === 0}
            isLast={index === rows.length - 1}
            isBusy={isBusy}
            onRename={(name) =>
              setRows(
                rows.map((entry) =>
                  entry.key === row.key ? { ...entry, name } : entry,
                ),
              )
            }
            onChangeKind={(kind) =>
              setRows(
                rows.map((entry) =>
                  entry.key === row.key ? { ...entry, kind } : entry,
                ),
              )
            }
            onMove={(offset) => handleMove(row, offset)}
            onRemove={() => handleRemove(row)}
          />
        ))}
      </ListBoxRows>

      {errorMessage === null ? null : (
        <div className="border-border border-t p-4">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      )}

      <ListBoxFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isBusy || rows.length >= PIPELINE_STAGE_MAX_COUNT}
          className="cursor-pointer"
          onClick={() =>
            setRows([
              ...rows,
              {
                key: crypto.randomUUID(),
                id: null,
                name: "",
                kind: PipelineStageKind.Custom,
                leadCount: 0,
              },
            ])
          }
        >
          <Plus aria-hidden />
          Add stage
        </Button>

        <Button
          type="button"
          disabled={isBusy || !isSaveable}
          className="cursor-pointer"
          onClick={handleSave}
        >
          {isBusy ? "Saving…" : "Save stages"}
        </Button>
      </ListBoxFooter>
    </ListBox>
  );
}
