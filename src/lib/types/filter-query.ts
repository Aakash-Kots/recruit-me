// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A filter box query split into `key=value` qualifiers and the remaining free text. */
export type ParsedFilterQuery<TKey extends string> = {
  qualifiers: Partial<Record<TKey, string[]>>;
  text: string;
};

/** Input to parse a filter box query against the qualifier keys a view understands. */
export type ParseFilterQueryInput<TKey extends string> = {
  query: string;
  qualifierKeys: readonly TKey[];
};

/** Input to write a parsed filter query back out as filter box text, qualifiers in key order. */
export type FormatFilterQueryInput<TKey extends string> = {
  parsed: ParsedFilterQuery<TKey>;
  qualifierKeys: readonly TKey[];
};

/** Input to add or remove one qualifier value in a filter box query. */
export type ToggleFilterQueryValueInput<TKey extends string> = {
  query: string;
  qualifierKeys: readonly TKey[];
  key: TKey;
  value: string;
};

/** Props of a filter menu that ticks qualifier values in and out of a filter box query. */
export type FilterValueMenuProps = {
  label: string;
  emptyLabel: string;
  options: string[];
  /** Ticked values, already reduced with toFilterToken. */
  selectedTokens: string[];
  onToggle: (option: string) => void;
};
