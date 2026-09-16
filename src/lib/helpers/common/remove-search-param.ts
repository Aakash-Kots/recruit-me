// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RemoveSearchParamInput = {
  pathname: string;
  /** The current query string, with or without its leading `?`. */
  search: string;
  key: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The href for `pathname` with every `key` dropped from the query and the other params kept. */
export function removeSearchParam({
  pathname,
  search,
  key,
}: RemoveSearchParamInput): string {
  const params = new URLSearchParams(search);
  params.delete(key);
  const query = params.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}
