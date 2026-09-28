"use client";

import {
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
  useEffect,
  useState,
} from "react";
import { ArrowUp, Stop } from "@phosphor-icons/react";
import {
  NestedActionMode,
  NestedActionSubmitKey,
} from "@/lib/enums/nested-action-textbox";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/shadcn-components/input-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NestedAction =
  | {
      mode: NestedActionMode.Send;
      /** The button's accessible name, and the verb in the shortcut hint. */
      label: string;
      canSend: boolean;
      onSend: () => void;
    }
  | {
      mode: NestedActionMode.Stop;
      label: string;
      onStop: () => void;
    };

type NestedActionTextboxProps = {
  placeholder: string;
  /** Held by the caller, so something outside the box can fill or clear the draft. */
  value: string;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onSelect?: (event: SyntheticEvent<HTMLTextAreaElement>) => void;
  /** Runs before the box's own key handling; true swallows the key, as an open picker does. */
  interceptKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  submitKey: NestedActionSubmitKey;
  action: NestedAction;
  /** Hard cap handed to the field; null leaves it uncapped. */
  maxLength: number | null;
  /** Pixel ceiling the field grows to before it scrolls; null lets it grow with the draft. */
  maxHeight: number | null;
  isDisabled: boolean;
  /** Keeps the action row open without focus, for a control that must stay reachable. */
  isHeldOpen: boolean;
  /** What the draft carries, drawn between the field and the action row; pins the box open. */
  cargoSlot: ReactNode | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** How close to `maxLength` the draft must get before the count replaces the shortcut hint. */
const CHARACTER_COUNT_REVEAL_THRESHOLD = 100;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// It rests as one line and unfolds its action row on focus. Focus is tracked on the
// group, not the field, so clicking the button reads as focus moving within the box.
/** A textbox whose action button sits inside its own border, so field and controls read as one control. */
export function NestedActionTextbox({
  placeholder,
  value,
  onChange,
  onSelect,
  interceptKeyDown,
  textareaRef,
  submitKey,
  action,
  maxLength,
  maxHeight,
  isDisabled,
  isHeldOpen,
  cargoSlot,
}: NestedActionTextboxProps) {
  const [isFocused, setIsFocused] = useState(false);
  // Assume the ⌘ form so the server and every Mac agree on first paint.
  const [isMacKeyboard, setIsMacKeyboard] = useState(true);

  // A draft in progress keeps the row open after blur, so the button never slides
  // out from under the pointer on its way to a click.
  const isExpanded =
    isFocused || isHeldOpen || value.length > 0 || cargoSlot !== null;
  const isNearCharacterLimit =
    maxLength !== null &&
    maxLength - value.length <= CHARACTER_COUNT_REVEAL_THRESHOLD;
  const shortcut =
    submitKey === NestedActionSubmitKey.Enter
      ? "↵"
      : isMacKeyboard
        ? "⌘↵"
        : "Ctrl+↵";

  // The platform is only readable in the browser, so it is corrected on mount.
  useEffect(() => {
    setIsMacKeyboard(navigator.userAgent.includes("Mac"));
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (interceptKeyDown?.(event)) return;
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    const isSubmitKey =
      submitKey === NestedActionSubmitKey.Enter
        ? !event.shiftKey
        : event.metaKey || event.ctrlKey;
    if (!isSubmitKey) return;
    event.preventDefault();
    if (action.mode === NestedActionMode.Send && action.canSend && !isDisabled) {
      action.onSend();
    }
  }

  // The primitive's 3px focus ring reads as a slab around a box this tall; a hairline suits it.
  return (
    <InputGroup
      data-disabled={isDisabled}
      className="bg-background has-[[data-slot=input-group-control]:focus-visible]:ring-[1.5px]"
      onFocus={() => setIsFocused(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
          return;
        }
        setIsFocused(false);
      }}
    >
      <InputGroupTextarea
        ref={textareaRef}
        value={value}
        disabled={isDisabled}
        maxLength={maxLength ?? undefined}
        placeholder={placeholder}
        // Inline because the ceiling is a runtime number the class scan cannot see.
        style={maxHeight !== null ? { maxHeight } : undefined}
        className={cn(
          "text-sm transition-[min-height] duration-200 ease-out",
          isExpanded ? "min-h-16 pb-0" : "min-h-9 py-2",
          maxHeight !== null && "overflow-y-auto",
        )}
        onChange={onChange}
        onSelect={onSelect}
        onKeyDown={handleKeyDown}
      />
      {cargoSlot !== null && (
        <InputGroupAddon
          align="block-end"
          className="flex-wrap pt-1 pb-0 font-normal"
        >
          {cargoSlot}
        </InputGroupAddon>
      )}

      {/* Kept mounted so the row unfolds rather than pops in, and inert while
          folded so the hidden button is neither a tab stop nor a hit target. */}
      <InputGroupAddon
        align="block-end"
        inert={!isExpanded}
        className={cn(
          "gap-2 overflow-hidden transition-all duration-200 ease-out",
          isExpanded
            ? "max-h-20 pt-1 pb-3 opacity-100"
            : "max-h-0 py-0 opacity-0",
        )}
      >
        {maxLength !== null && isNearCharacterLimit ? (
          <span
            className={cn(
              // Tucked into the row's bottom padding so it reads as a gauge, not a label.
              "-mb-2 shrink-0 self-end font-mono text-[10px] tabular-nums select-none",
              value.length >= maxLength
                ? "text-destructive"
                : "text-muted-foreground/70",
            )}
          >
            {value.length}/{maxLength}
          </span>
        ) : (
          // Nothing sends while stopping, so there is no shortcut to teach.
          action.mode === NestedActionMode.Send && (
            <span className="min-w-0 truncate text-xs font-normal text-muted-foreground/70 select-none">
              {shortcut} to {action.label.toLowerCase()}
            </span>
          )
        )}
        {action.mode === NestedActionMode.Send ? (
          <PrimaryCtaButton
            size="icon-sm"
            aria-label={action.label}
            className="ml-auto size-7 cursor-pointer"
            disabled={!action.canSend || isDisabled}
            onClick={action.onSend}
          >
            <ArrowUp weight="bold" />
          </PrimaryCtaButton>
        ) : (
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={action.label}
            className="ml-auto size-7 cursor-pointer"
            onClick={action.onStop}
          >
            <Stop weight="fill" />
          </Button>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
