import Link from "next/link";
import { Star } from "@phosphor-icons/react/ssr";
import { ProfileSection } from "@/app/dashboard/components/profile-section";
import { AppRoute } from "@/lib/enums/routes";
import type {
  GithubProfileRepository,
  GithubProfileSummary,
} from "@/lib/types/github";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileGithubSummaryProps = {
  summary: GithubProfileSummary | null;
};

type RepositoryRowProps = {
  repository: GithubProfileRepository;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RepositoryRow({ repository }: RepositoryRowProps) {
  return (
    <li className="border-border/60 flex flex-col gap-1 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <a
          href={repository.url}
          target="_blank"
          rel="noreferrer"
          className="hover:text-primary cursor-pointer font-mono text-sm font-medium underline-offset-4 hover:underline"
        >
          {repository.nameWithOwner}
        </a>
        <span className="text-muted-foreground flex items-center gap-3 font-mono text-xs">
          {repository.stargazerCount > 0 ? (
            <span className="flex items-center gap-1">
              <Star weight="fill" className="size-3" />
              {repository.stargazerCount}
            </span>
          ) : null}
          <span>
            {repository.candidateCommitCount} commit
            {repository.candidateCommitCount === 1 ? "" : "s"}
          </span>
        </span>
      </div>
      {repository.description ? (
        <p className="text-muted-foreground text-sm">{repository.description}</p>
      ) : null}
      {repository.primaryLanguage ? (
        <span className="text-muted-foreground text-xs">
          {repository.primaryLanguage}
        </span>
      ) : null}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The candidate's public GitHub footprint: totals, languages, top repositories. */
export function ProfileGithubSummary({ summary }: ProfileGithubSummaryProps) {
  if (!summary) {
    return (
      <ProfileSection title="GitHub">
        <p className="text-muted-foreground text-sm">
          <Link
            href={AppRoute.Github}
            className="text-primary cursor-pointer underline underline-offset-4"
          >
            Connect GitHub
          </Link>{" "}
          to show the repositories and commits behind your claims.
        </p>
      </ProfileSection>
    );
  }

  return (
    <ProfileSection
      title="GitHub"
      description={`@${summary.login} · ${summary.repositoryCount} public repositories · ${summary.candidateCommitCount} commits`}
    >
      <div className="flex flex-col gap-4">
        {summary.topLanguages.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {summary.topLanguages.map((language) => (
              <Badge key={language} variant="secondary">
                {language}
              </Badge>
            ))}
          </div>
        ) : null}

        {summary.topRepositories.length > 0 ? (
          <ul className="flex flex-col gap-4">
            {summary.topRepositories.map((repository) => (
              <RepositoryRow
                key={repository.nameWithOwner}
                repository={repository}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            No public, non-fork repositories synced yet.
          </p>
        )}
      </div>
    </ProfileSection>
  );
}
