"use client";

import { Plus, Trash } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shadcn-components/input-group";
import { Label } from "@/shadcn-components/label";
import { RowIconButton } from "@/shared-components/row-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Generic over the item so a bare string list and a list of id-keyed entries,
// whose ids the evaluation cites, share one editor.
type ScenarioTextListFieldProps<Item> = {
  label: string;
  /** A line under the label on what to write; null for none. */
  hint: string | null;
  items: readonly Item[];
  /** A stable key for a row; a bare string list keys by position. */
  getKey: (item: Item, index: number) => string;
  getText: (item: Item) => string;
  withText: (item: Item, text: string) => Item;
  createItem: () => Item;
  maxItems: number;
  maxLength: number;
  placeholder: string;
  /** The Add button's label, such as "Add an offer". */
  addLabel: string;
  onChange: (next: Item[]) => void;
};

/** A list of bare strings, which carries no ids of its own. */
type ScenarioStringListFieldProps = Omit<
  ScenarioTextListFieldProps<string>,
  "getKey" | "getText" | "withText" | "createItem"
>;

type ScenarioTextListRowProps = {
  label: string;
  position: number;
  text: string;
  maxLength: number;
  placeholder: string;
  onChange: (text: string) => void;
  onRemove: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One line of the list, with its character count and a remove control. */
function ScenarioTextListRow({
  label,
  position,
  text,
  maxLength,
  placeholder,
  onChange,
  onRemove,
}: ScenarioTextListRowProps) {
  return (
    <li className="flex items-center gap-1">
      <InputGroup>
        <InputGroupInput
          aria-label={`${label} ${position}`}
          value={text}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText className="font-mono text-xs tabular-nums">
            {text.length}/{maxLength}
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <RowIconButton
        label={`Remove ${label.toLowerCase()} ${position}`}
        icon={Trash}
        isDisabled={false}
        onClick={onRemove}
      />
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A labelled list of one-line scenario entries, each editable and removable, with an Add up to the cap. */
export function ScenarioTextListField<Item>({
  label,
  hint,
  items,
  getKey,
  getText,
  withText,
  createItem,
  maxItems,
  maxLength,
  placeholder,
  addLabel,
  onChange,
}: ScenarioTextListFieldProps<Item>) {
  const isAtCap = items.length >= maxItems;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <Label>{label}</Label>
        {hint === null ? null : (
          <p className="text-muted-foreground text-xs text-pretty">{hint}</p>
        )}
      </div>
      {items.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {items.map((item, index) => (
            <ScenarioTextListRow
              key={getKey(item, index)}
              label={label}
              position={index + 1}
              text={getText(item)}
              maxLength={maxLength}
              placeholder={placeholder}
              onChange={(text) =>
                onChange(
                  items.map((entry, entryIndex) =>
                    entryIndex === index ? withText(entry, text) : entry,
                  ),
                )
              }
              onRemove={() =>
                onChange(items.filter((_, entryIndex) => entryIndex !== index))
              }
            />
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAtCap}
        className="cursor-pointer self-start"
        onClick={() => onChange([...items, createItem()])}
      >
        <Plus aria-hidden />
        {isAtCap ? `${maxItems} at most` : addLabel}
      </Button>
    </div>
  );
}

// Keyed by position: the rows are only ever removed, never reordered, and each
// input is controlled, so a removal shifts the values without stale state.
/** A labelled list of plain one-line entries, such as offers or resolutions. */
export function ScenarioStringListField(props: ScenarioStringListFieldProps) {
  return (
    <ScenarioTextListField
      {...props}
      getKey={(_, index) => String(index)}
      getText={(text) => text}
      withText={(_, text) => text}
      createItem={() => ""}
    />
  );
}
