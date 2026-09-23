"use client";

import { CaretDown } from "@phosphor-icons/react";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type { FilterValueMenuProps } from "@/lib/types/filter-query";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Selecting keeps the menu open, so several values can be ticked in one visit.
/** A dropdown of checkable values for one filter box qualifier. */
export function FilterValueMenu({
  label,
  emptyLabel,
  options,
  selectedTokens,
  onToggle,
}: FilterValueMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="cursor-pointer">
          {label}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Filter by {label.toLowerCase()}</DropdownMenuLabel>
        {options.length === 0 ? (
          <DropdownMenuItem disabled>{emptyLabel}</DropdownMenuItem>
        ) : (
          options.map((option) => (
            <DropdownMenuCheckboxItem
              key={option}
              checked={selectedTokens.includes(toFilterToken(option))}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={() => onToggle(option)}
              className="cursor-pointer"
            >
              {option}
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
