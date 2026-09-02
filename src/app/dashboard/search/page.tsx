import type { Metadata } from "next";
import { SearchTerminalShell } from "@/app/dashboard/search/components/search-terminal-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchPageProps = {
  searchParams: Promise<{ q?: string; drop?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Metadata */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Search · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// The query lives in the URL rather than in component state: a search is a read,
// so it stays shareable, reloadable, and back-buttonable for free.
/** Routes the query into the search terminal; the dashboard layout gates access. */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q, drop } = await searchParams;

  return (
    <SearchTerminalShell
      rawQuery={typeof q === "string" ? q : null}
      rawDrops={drop}
    />
  );
}
