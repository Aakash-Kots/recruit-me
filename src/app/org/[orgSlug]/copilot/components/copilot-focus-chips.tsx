"use client";

import {
  Briefcase,
  ClipboardText,
  FileText,
  type Icon,
  IdentificationCard,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import type { CopilotEntity } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotFocusChipsProps = {
  entities: readonly CopilotEntity[];
  /** Null renders the chips read-only, as on a sent message. */
  onRemove: ((entity: CopilotEntity) => void) | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENTITY_ICONS: Record<CopilotEntityKind, Icon> = {
  [CopilotEntityKind.Assessment]: ClipboardText,
  [CopilotEntityKind.Candidate]: UserCircle,
  [CopilotEntityKind.Role]: Briefcase,
  [CopilotEntityKind.Lead]: IdentificationCard,
  [CopilotEntityKind.Brief]: FileText,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace records pinned to a message, each as a labelled chip. */
export function CopilotFocusChips({
  entities,
  onRemove,
}: CopilotFocusChipsProps) {
  if (entities.length === 0) return null;

  return (
    <ul className="flex flex-wrap gap-1.5">
      {entities.map((entity) => {
        const EntityIcon = ENTITY_ICONS[entity.kind];
        return (
          <li
            key={`${entity.kind}:${entity.id}`}
            className="flex max-w-64 items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground"
          >
            <EntityIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              {entity.label}
              {entity.sublabel !== null && (
                <span className="text-muted-foreground">
                  {" "}
                  · {entity.sublabel}
                </span>
              )}
            </span>
            {onRemove !== null && (
              <button
                type="button"
                aria-label={`Unpin ${entity.label}`}
                onClick={() => onRemove(entity)}
                className="-mr-1 cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
