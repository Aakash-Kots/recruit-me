"use client";

import { type ReactNode, useRef } from "react";
import { CaretDown, X } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { Input } from "@/shadcn-components/input";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FilterBarProps<TKey extends string> = {
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  qualifierKeys: readonly TKey[];
  filterMenu?: ReactNode;
  trailing?: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The query stays fully controlled so a page can drive it from URL state; parsing
// `key=value` qualifiers out of it is the caller's job via parseFilterQuery.
/** A filter input with a qualifier menu and clear button, in the kit's joined-segment style. */
export function FilterBar<TKey extends string>({
  query,
  onQueryChange,
  placeholder,
  qualifierKeys,
  filterMenu,
  trailing,
}: FilterBarProps<TKey>) {
  const inputRef = useRef<HTMLInputElement>(null);

  function appendQualifier(key: TKey) {
    const trimmed = query.trim();
    onQueryChange(trimmed.length === 0 ? `${key}=` : `${trimmed} ${key}=`);
  }

  function clearQuery() {
    onQueryChange("");
    inputRef.current?.focus();
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-md border border-input bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-full rounded-none border-r border-border"
            >
              Filters
              <CaretDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              inputRef.current?.focus();
            }}
          >
            {filterMenu ?? (
              <>
                <DropdownMenuLabel>Add a qualifier</DropdownMenuLabel>
                {qualifierKeys.map((key) => (
                  <DropdownMenuItem
                    key={key}
                    className="cursor-pointer"
                    onSelect={() => appendQualifier(key)}
                  >
                    <span className="font-mono">{key}=</span>
                  </DropdownMenuItem>
                ))}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Input
          ref={inputRef}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          spellCheck={false}
          autoComplete="off"
          className="h-full flex-1 rounded-none border-0 bg-transparent font-mono text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {query.length > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear filter"
            className="h-full rounded-none"
            onClick={clearQuery}
          >
            <X />
          </Button>
        )}
      </div>
      {trailing}
    </div>
  );
}
