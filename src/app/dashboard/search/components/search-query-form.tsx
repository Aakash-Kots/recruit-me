"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchQueryFormProps = {
  defaultQuery: string | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The query box. Submitting navigates, because the query belongs in the URL. */
export function SearchQueryForm({ defaultQuery }: SearchQueryFormProps) {
  const router = useRouter();
  const [isNavigating, startNavigating] = useTransition();
  const [draft, setDraft] = useState(defaultQuery ?? "");

  function handleSubmitSearch(event: React.FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    if (query.length === 0) return;

    startNavigating(() => {
      router.push(`${AppRoute.Search}?q=${encodeURIComponent(query)}`);
    });
  }

  function handleQueryKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter submits and Shift+Enter breaks the line: recruiter queries run to a
    // few sentences, so the box has to accept newlines without swallowing intent.
    if (event.key === "Enter" && !event.shiftKey) {
      handleSubmitSearch(event);
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmitSearch}>
      <Textarea
        value={draft}
        rows={3}
        maxLength={SEARCH_QUERY_MAX_CHARACTERS}
        placeholder="Senior backend engineer, Go or Rust, who has actually shipped distributed systems in production."
        aria-label="Search query"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleQueryKeyDown}
      />

      <div className="flex items-center justify-between gap-4">
        <p className="text-muted-foreground text-xs">
          {draft.length} / {SEARCH_QUERY_MAX_CHARACTERS} characters
        </p>
        <Button
          type="submit"
          className="w-fit cursor-pointer"
          disabled={isNavigating || draft.trim().length === 0}
        >
          <MagnifyingGlass weight="fill" />
          {isNavigating ? "Searching…" : "Search"}
        </Button>
      </div>
    </form>
  );
}
