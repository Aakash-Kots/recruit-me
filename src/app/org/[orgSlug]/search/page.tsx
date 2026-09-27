import type { Metadata } from "next";
import { SearchTerminalShell } from "@/app/org/[orgSlug]/search/components/search-terminal-shell";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchPageProps = {
  params: Promise<{ orgSlug: string }>;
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
/** Routes the query into the search terminal; the workspace layout gates access. */
export default async function SearchPage({
  params,
  searchParams,
}: SearchPageProps) {
  const [{ orgSlug }, { q, drop }] = await Promise.all([params, searchParams]);

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Search" />
      <SearchTerminalShell
        orgSlug={orgSlug}
        rawQuery={typeof q === "string" ? q : null}
        rawDrops={drop}
      />
    </div>
  );
}
