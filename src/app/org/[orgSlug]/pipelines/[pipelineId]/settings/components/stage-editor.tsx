"use client";

import { ArrowDown, ArrowUp, Plus, Trash, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspacePipelineStages } from "@/app/org/[orgSlug]/actions";
import {
  PIPELINE_STAGE_KIND_LABELS,
  PIPELINE_STAGE_MAX_COUNT,
  PIPELINE_STAGE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/pipelines";
import { PipelineStageKind } from "@/lib/enums/pipelines";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { PipelineSettingsStage } from "@/lib/types/pipelines";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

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
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  onRename: (name: string) => void;
  onChangeKind: (kind: PipelineStageKind) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type ReassignmentRowProps = {
  stranded: StrandedStage;
  targets: StageRow[];
  onChoose: (toStageId: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StageRowFields({
  row,
  isFirst,
  isLast,
  isBusy,
  onRename,
  onChangeKind,
  onMove,
  onRemove,
}: StageRowFieldsProps) {
  return (
    <li className="flex items-center gap-2">
      <Input
        value={row.name}
        maxLength={PIPELINE_STAGE_NAME_MAX_CHARACTERS}
        placeholder="Stage name"
        aria-label="Stage name"
        disabled={isBusy}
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

      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Move stage earlier"
        disabled={isBusy || isFirst}
        className="cursor-pointer"
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Move stage later"
        disabled={isBusy || isLast}
        className="cursor-pointer"
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Delete stage"
        disabled={isBusy}
        className="cursor-pointer"
        onClick={onRemove}
      >
        <Trash aria-hidden />
      </Button>
    </li>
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
        <SelectTrigger className="w-44 cursor-pointer" size="sm">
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
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setStranded([]);
    router.refresh();
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-sm font-medium">Stages</h2>

        <ul className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <StageRowFields
              key={row.key}
              row={row}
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
        </ul>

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

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <div className="flex items-center gap-2">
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
        </div>
      </CardContent>
    </Card>
  );
}
