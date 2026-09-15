"use client";

import { ArrowDown, ArrowUp, Plus, Trash, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspaceBriefRubric } from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_RUBRIC_CRITERION_DESCRIPTION_MAX_CHARACTERS,
  ASSESSMENT_RUBRIC_CRITERION_TITLE_MAX_CHARACTERS,
  ASSESSMENT_RUBRIC_MAX_CRITERIA,
  ASSESSMENT_RUBRIC_MAX_WEIGHT,
  DEFAULT_RUBRIC_CRITERION_WEIGHT,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { normalizeRubricWeights } from "@/lib/helpers/assessments/normalize-rubric-weights";
import type { RubricCriterionView } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Textarea } from "@/shadcn-components/textarea";
import { AlertBanner } from "@/shared-components/alert-banner";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RubricEditorProps = {
  organizationId: string;
  briefId: string;
  criteria: RubricCriterionView[];
};

// `key` rather than `id`, because a criterion that does not exist yet has no id
// and React still has to tell two blank rows apart.
type CriterionRow = {
  key: string;
  id: string | null;
  title: string;
  description: string;
  weight: string;
};

type CriterionRowFieldsProps = {
  row: CriterionRow;
  weightShare: number;
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  onEdit: (patch: Partial<CriterionRow>) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type RubricHeaderProps = {
  isAddDisabled: boolean;
  onAdd: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RubricHeader({ isAddDisabled, onAdd }: RubricHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex min-w-0 flex-col py-1">
        <h2 className="text-sm font-semibold">Rubric</h2>
        <p className="text-muted-foreground text-xs text-pretty">
          Weights are relative. The percentage beside each one is its share of
          the score.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAddDisabled}
        className="cursor-pointer"
        onClick={onAdd}
      >
        <Plus aria-hidden />
        Add criterion
      </Button>
    </ListBoxHeader>
  );
}

function CriterionRowFields({
  row,
  weightShare,
  isFirst,
  isLast,
  isBusy,
  onEdit,
  onMove,
  onRemove,
}: CriterionRowFieldsProps) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-2">
        <Input
          value={row.title}
          maxLength={ASSESSMENT_RUBRIC_CRITERION_TITLE_MAX_CHARACTERS}
          placeholder="Criterion"
          aria-label="Criterion title"
          disabled={isBusy}
          onChange={(event) => onEdit({ title: event.target.value })}
        />

        <Input
          type="number"
          inputMode="numeric"
          value={row.weight}
          min={1}
          max={ASSESSMENT_RUBRIC_MAX_WEIGHT}
          aria-label="Criterion weight"
          disabled={isBusy}
          className="w-20 shrink-0"
          onChange={(event) => onEdit({ weight: event.target.value })}
        />
        <span className="text-muted-foreground w-10 shrink-0 text-right font-mono text-xs">
          {Math.round(weightShare * 100)}%
        </span>

        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move criterion earlier"
            disabled={isBusy || isFirst}
            className="cursor-pointer"
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move criterion later"
            disabled={isBusy || isLast}
            className="cursor-pointer"
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Delete criterion"
            disabled={isBusy}
            className="hover:text-status-red cursor-pointer"
            onClick={onRemove}
          >
            <Trash aria-hidden />
          </Button>
        </div>
      </div>

      <Textarea
        value={row.description}
        maxLength={ASSESSMENT_RUBRIC_CRITERION_DESCRIPTION_MAX_CHARACTERS}
        placeholder="What a reviewer is looking for here."
        aria-label="Criterion description"
        disabled={isBusy}
        className="min-h-16 text-sm"
        onChange={(event) => onEdit({ description: event.target.value })}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Weights are whatever the company likes and the percentages are derived, so
// adding a criterion visibly takes share from the others before anything saves.
/** Edits a brief's whole rubric: adds, renames, reorders and deletes. */
export function RubricEditor({
  organizationId,
  briefId,
  criteria,
}: RubricEditorProps) {
  const router = useRouter();
  const [rows, setRows] = useState<CriterionRow[]>(
    criteria.map((criterion) => ({
      key: criterion.id,
      id: criterion.id,
      title: criterion.title,
      description: criterion.description,
      weight: String(criterion.weight),
    })),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const shares = normalizeRubricWeights(
    rows.map((row) => ({ weight: Number(row.weight) || 0 })),
  );
  const isSaveable =
    rows.length > 0 &&
    rows.every(
      (row) =>
        row.title.trim() !== "" &&
        row.description.trim() !== "" &&
        Number(row.weight) > 0,
    );

  function handleMove(row: CriterionRow, offset: number) {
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
      const result = await saveWorkspaceBriefRubric({
        organizationId,
        briefId,
        criteria: rows.map((row) => ({
          id: row.id,
          title: row.title,
          description: row.description,
          weight: Number(row.weight),
        })),
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      // Resynced from the saved rows rather than kept: an issued brief writes a
      // whole new generation, and the ids held here are dead the moment it does.
      setRows(
        result.data.map((criterion) => ({
          key: criterion.id,
          id: criterion.id,
          title: criterion.title,
          description: criterion.description,
          weight: String(criterion.weight),
        })),
      );
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <ListBox>
      <RubricHeader
        isAddDisabled={isBusy || rows.length >= ASSESSMENT_RUBRIC_MAX_CRITERIA}
        onAdd={() =>
          setRows([
            ...rows,
            {
              key: crypto.randomUUID(),
              id: null,
              title: "",
              description: "",
              weight: String(DEFAULT_RUBRIC_CRITERION_WEIGHT),
            },
          ])
        }
      />

      <ListBoxRows>
        {rows.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            No criteria yet
          </p>
        ) : (
          rows.map((row, index) => (
            <CriterionRowFields
              key={row.key}
              row={row}
              weightShare={shares[index]?.weightShare ?? 0}
              isFirst={index === 0}
              isLast={index === rows.length - 1}
              isBusy={isBusy}
              onEdit={(patch) =>
                setRows(
                  rows.map((entry) =>
                    entry.key === row.key ? { ...entry, ...patch } : entry,
                  ),
                )
              }
              onMove={(offset) => handleMove(row, offset)}
              onRemove={() =>
                setRows(rows.filter((entry) => entry.key !== row.key))
              }
            />
          ))
        )}
      </ListBoxRows>

      <ListBoxFooter>
        {errorMessage === null ? null : (
          <div className="w-full">
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          </div>
        )}
        <Button
          type="button"
          size="sm"
          disabled={isBusy || !isSaveable}
          className="ml-auto cursor-pointer"
          onClick={handleSave}
        >
          {isBusy ? "Saving…" : "Save rubric"}
        </Button>
      </ListBoxFooter>
    </ListBox>
  );
}
