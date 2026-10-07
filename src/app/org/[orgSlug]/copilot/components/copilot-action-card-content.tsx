"use client";

import { useState } from "react";
import { Info } from "@phosphor-icons/react";
import { CopilotBriefBodyDiff } from "@/app/org/[orgSlug]/copilot/components/copilot-brief-body-diff";
import {
  COPILOT_ACTION_CARD_BLOCK_LABELS,
  COPILOT_ACTION_CARD_SECTION_LABELS,
} from "@/lib/constants/copilot";
import {
  CopilotActionCardBlockKind,
  CopilotActionCardLayout,
  CopilotActionCardRowKind,
  CopilotActionCardSection,
  CopilotActionCardValueKind,
  CopilotActionListItemChange,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import type {
  CopilotActionCardBlock,
  CopilotActionCardBody,
  CopilotActionCardRow,
  CopilotActionCardValue,
  CopilotActionListItem,
} from "@/lib/types/copilot";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotActionCardContentProps = {
  body: CopilotActionCardBody;
};

type CardValueProps = {
  value: CopilotActionCardValue;
  /** The before side of a change, which reads quieter than the after side. */
  isFormer: boolean;
};

type ListValueProps = {
  items: CopilotActionListItem[];
};

type DraftedBodyProps = {
  body: string;
};

type CardBlockProps = {
  block: CopilotActionCardBlock;
};

type RegionLabelProps = {
  children: string;
};

type UnchangedSettingsProps = {
  labels: string[];
};

type ChangeTableProps = {
  rows: CopilotActionCardRow[];
  unchangedSettings: string[];
};

type GroupedRowProps = {
  row: CopilotActionCardRow;
};

type GroupedSectionsProps = {
  body: CopilotActionCardBody;
};

type CardNotesProps = {
  notes: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Past either bound the body is clamped behind Show more, so a long draft
// cannot push the card's buttons out of view.
const BODY_CLAMP_MIN_CHARS = 280;
const BODY_CLAMP_MIN_LINES = 4;

const LIST_ITEM_MARKERS: Record<CopilotActionListItemChange, string> = {
  [CopilotActionListItemChange.Kept]: "",
  [CopilotActionListItemChange.Added]: "+",
  [CopilotActionListItemChange.Removed]: "−",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A list value: numbered when nothing in it moves, marked + and − when an edit adds or drops items. */
function ListValue({ items }: ListValueProps) {
  if (items.length === 0) {
    return <span className="text-muted-foreground">None</span>;
  }
  const isChange = items.some(
    (item) => item.change !== CopilotActionListItemChange.Kept,
  );
  if (!isChange) {
    return (
      <ol className="flex list-decimal flex-col gap-1 pl-4">
        {items.map((item, index) => (
          <li key={index}>
            {item.text}
            {item.note !== null && (
              <span className="text-muted-foreground"> · {item.note}</span>
            )}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item, index) => (
        <li
          key={index}
          className={cn(
            "flex gap-2",
            item.change === CopilotActionListItemChange.Removed &&
              "text-muted-foreground line-through",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "w-2 shrink-0 font-mono",
              item.change === CopilotActionListItemChange.Added &&
                "text-status-green",
              item.change === CopilotActionListItemChange.Removed &&
                "text-status-red",
            )}
          >
            {LIST_ITEM_MARKERS[item.change]}
          </span>
          <span className="min-w-0">
            {item.text}
            {item.note !== null && (
              <span className="text-muted-foreground"> · {item.note}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One value of a row, in the tone of the side it sits on. */
function CardValue({ value, isFormer }: CardValueProps) {
  switch (value.kind) {
    case CopilotActionCardValueKind.Text:
      return (
        <span
          className={cn(
            "line-clamp-3 break-words",
            isFormer ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {value.text}
          {value.note !== null && (
            <span className="text-muted-foreground"> · {value.note}</span>
          )}
        </span>
      );
    case CopilotActionCardValueKind.Muted:
      return <span className="text-muted-foreground italic">{value.text}</span>;
    case CopilotActionCardValueKind.Status:
      return (
        <Badge variant={isFormer ? "outline" : "default"}>{value.label}</Badge>
      );
    case CopilotActionCardValueKind.List:
      return <ListValue items={value.items} />;
  }
}

// A note or a brief body is model-written text, so it is rendered as plain text
// under a rule, never as Markdown.
/** A drafted note or brief body, clamped behind Show more once it runs long. */
function DraftedBody({ body }: DraftedBodyProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong =
    body.length > BODY_CLAMP_MIN_CHARS ||
    body.split("\n").length > BODY_CLAMP_MIN_LINES;

  return (
    <div className="flex flex-col items-start gap-1 border-l-2 border-border pl-3">
      <p
        className={cn(
          "text-sm whitespace-pre-wrap text-foreground",
          isLong && !isExpanded && "line-clamp-4",
        )}
      >
        {body}
      </p>
      {isLong && (
        <button
          type="button"
          className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/** A card's prose: a drafted note or brief in full, or a brief edit as a diff. */
function CardBlock({ block }: CardBlockProps) {
  switch (block.kind) {
    case CopilotActionCardBlockKind.Note:
    case CopilotActionCardBlockKind.Brief:
      return <DraftedBody body={block.body} />;
    case CopilotActionCardBlockKind.BriefDiff:
      return <CopilotBriefBodyDiff from={block.from} to={block.to} />;
  }
}

/** The small caps label over a card region or section. */
function RegionLabel({ children }: RegionLabelProps) {
  return (
    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
      {children}
    </p>
  );
}

/** The settings an edit leaves alone, named in one quiet line. */
function UnchangedSettings({ labels }: UnchangedSettingsProps) {
  if (labels.length === 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Unchanged · {labels.join(", ")}
    </p>
  );
}

// Rows share one grid through subgrid, so labels and both value columns line up
// down the whole table while each row still draws its own rule.
/** Every row in one table: Before and After columns when anything changes, label and value otherwise. */
function ChangeTable({ rows, unchangedSettings }: ChangeTableProps) {
  const hasChanges = rows.some(
    (row) => row.kind === CopilotActionCardRowKind.Change,
  );
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div
        className={cn(
          "grid gap-x-4 text-sm",
          hasChanges
            ? "grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)_minmax(0,1fr)]"
            : "grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)]",
        )}
      >
        {hasChanges && (
          <div className="col-span-3 grid grid-cols-subgrid pb-1.5">
            <span />
            <RegionLabel>Before</RegionLabel>
            <RegionLabel>After</RegionLabel>
          </div>
        )}
        {rows.map((row, index) => (
          <div
            key={row.label}
            className={cn(
              "grid grid-cols-subgrid py-2",
              hasChanges ? "col-span-3" : "col-span-2",
              (hasChanges || index > 0) && "border-t border-border",
            )}
          >
            <span className="text-muted-foreground">{row.label}</span>
            {row.kind === CopilotActionCardRowKind.Change ? (
              <>
                <CardValue value={row.from} isFormer />
                <CardValue value={row.to} isFormer={false} />
              </>
            ) : (
              <div className={cn("min-w-0", hasChanges && "col-span-2")}>
                <CardValue value={row.value} isFormer={false} />
              </div>
            )}
          </div>
        ))}
      </div>
      <UnchangedSettings labels={unchangedSettings} />
    </div>
  );
}

/** One row of a grouped section: the label, then the value, or the old value above the new one. */
function GroupedRow({ row }: GroupedRowProps) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid px-3 py-2 text-sm">
      <span className="text-muted-foreground">{row.label}</span>
      {row.kind === CopilotActionCardRowKind.Change ? (
        <div className="flex min-w-0 flex-col gap-0.5">
          <CardValue value={row.from} isFormer />
          <div className="flex min-w-0 gap-1.5">
            <span aria-hidden className="text-muted-foreground">
              →
            </span>
            <CardValue value={row.to} isFormer={false} />
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <CardValue value={row.value} isFormer={false} />
        </div>
      )}
    </div>
  );
}

/** A long card's rows split into the setup page's sections, each in its own panel. */
function GroupedSections({ body }: GroupedSectionsProps) {
  const sections = Object.values(CopilotActionCardSection).filter(
    (section) =>
      body.rows.some((row) => row.section === section) ||
      (section === CopilotActionCardSection.Brief && body.block !== null),
  );
  return (
    <div className="flex flex-col gap-4 px-4 py-3">
      {sections.map((section) => (
        <section key={section} className="flex flex-col gap-1.5">
          <RegionLabel>
            {COPILOT_ACTION_CARD_SECTION_LABELS[section]}
          </RegionLabel>
          <div className="grid grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)] gap-x-4 divide-y divide-dashed divide-border rounded-lg ring-1 ring-border">
            {body.rows
              .filter((row) => row.section === section)
              .map((row) => (
                <GroupedRow key={row.label} row={row} />
              ))}
            {section === CopilotActionCardSection.Brief &&
              body.block !== null && (
                <div className="col-span-2 p-3">
                  <CardBlock block={body.block} />
                </div>
              )}
            {section === CopilotActionCardSection.Setup &&
              body.unchangedSettings.length > 0 && (
                <div className="col-span-2 px-3 py-2">
                  <UnchangedSettings labels={body.unchangedSettings} />
                </div>
              )}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Side effects worth reading before confirming, each on its own line. */
function CardNotes({ notes }: CardNotesProps) {
  return (
    <ul className="flex flex-col gap-1 px-4 py-3">
      {notes.map((note) => (
        <li
          key={note}
          className="flex items-start gap-1.5 text-xs text-muted-foreground"
        >
          <Info className="mt-0.5 shrink-0" />
          {note}
        </li>
      ))}
    </ul>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Returns sibling regions so the card's dividers fall between them.
/** What a card changes, as one table or as sections, then its prose and its side effects. */
export function CopilotActionCardContent({
  body,
}: CopilotActionCardContentProps) {
  const isGrouped = body.layout === CopilotActionCardLayout.Grouped;
  return (
    <>
      {isGrouped ? (
        <GroupedSections body={body} />
      ) : (
        body.rows.length > 0 && (
          <ChangeTable
            rows={body.rows}
            unchangedSettings={body.unchangedSettings}
          />
        )
      )}
      {!isGrouped && body.block !== null && (
        <div className="flex flex-col gap-2 px-4 py-3">
          <RegionLabel>
            {COPILOT_ACTION_CARD_BLOCK_LABELS[body.block.kind]}
          </RegionLabel>
          <CardBlock block={body.block} />
        </div>
      )}
      {body.notes.length > 0 && <CardNotes notes={body.notes} />}
    </>
  );
}
