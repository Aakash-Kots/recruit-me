import type { Metadata } from "next";
import { SearchView } from "@/app/dashboard/search/components/search-view";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchPageProps = {
  searchParams: Promise<{ q?: string }>;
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
/** Routes the query into the search view; the dashboard layout gates access. */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q } = await searchParams;

  return <SearchView rawQuery={typeof q === "string" ? q : null} />;
}
