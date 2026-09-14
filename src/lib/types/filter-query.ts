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
