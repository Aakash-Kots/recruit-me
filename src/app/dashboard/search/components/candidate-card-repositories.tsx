import { ArrowSquareOut, Star } from "@phosphor-icons/react/ssr";
import { SEARCH_CANDIDATE_CARD_TOPIC_LIMIT } from "@/lib/constants/search-terminal";
import { formatMonthYear } from "@/lib/helpers/common/format-month-year";
import type { SearchTerminalRepository } from "@/lib/schemas";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardRepositoriesProps = {
  repositories: SearchTerminalRepository[];
};

type CandidateRepositoryRowProps = {
  repository: SearchTerminalRepository;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The muted line under a repository: what it is written in and how much of it is theirs. */
function toRepositoryMeta(repository: SearchTerminalRepository): string[] {
  const lastActive =
    repository.lastActiveAt === null
      ? null
      : formatMonthYear(repository.lastActiveAt);

  return [
    ...(repository.languages.length > 0
      ? [repository.languages.join(", ")]
      : []),
    `${repository.candidateCommitCount} ${repository.candidateCommitCount === 1 ? "commit" : "commits"}`,
    ...(lastActive === null ? [] : [`active ${lastActive}`]),
  ];
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateRepositoryRow({ repository }: CandidateRepositoryRowProps) {
  const topics = repository.topics.slice(0, SEARCH_CANDIDATE_CARD_TOPIC_LIMIT);

  return (
    <li className="flex flex-col gap-1">
      <a
        href={repository.url}
        target="_blank"
        rel="noreferrer"
        className="hover:text-primary inline-flex w-fit cursor-pointer items-center gap-1 font-mono text-sm transition-colors"
      >
        {repository.nameWithOwner}
        <ArrowSquareOut aria-hidden className="size-3.5" />
      </a>

      {repository.description === null ? null : (
        <p className="text-muted-foreground truncate text-sm">
          {repository.description}
        </p>
      )}

      <p className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-xs">
        {toRepositoryMeta(repository).join(" · ")}
        {/* Zero stars is noise and mild shaming, so the token only ever appears
            when there is a number worth reading. */}
        {repository.stargazerCount > 0 ? (
          <span className="inline-flex items-center gap-0.5">
            <span aria-hidden>·</span>
            <Star aria-hidden className="size-3" />
            {repository.stargazerCount}
          </span>
        ) : null}
      </p>

      {topics.length > 0 ? (
        <ul role="list" className="flex flex-wrap gap-1 pt-0.5">
          {topics.map((topic) => (
            <li key={topic}>
              <Badge variant="secondary" className="font-normal">
                {topic}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Public, non-fork repositories only — the service draws that line, and the
// card cannot re-widen it. Ordered by the candidate's own footprint rather than
// by stars, so what they built outranks what they starred a fix into.
// Every repository the wire carried, with no second cap and no "N more" line:
// the list is already capped at SEARCH_RESULT_REPOSITORY_LIMIT server-side, and
// a card that hides rows has to have somewhere to show them. It does not — the
// expansion is about claims and their sources, not about repositories.
/** What this person has actually shipped, as rows rather than as prose. */
export function CandidateCardRepositories({
  repositories,
}: CandidateCardRepositoriesProps) {
  if (repositories.length === 0) return null;

  return (
    <ul role="list" className="flex flex-col gap-3">
      {repositories.map((repository) => (
        <CandidateRepositoryRow
          key={repository.githubRepositoryId}
          repository={repository}
        />
      ))}
    </ul>
  );
}
