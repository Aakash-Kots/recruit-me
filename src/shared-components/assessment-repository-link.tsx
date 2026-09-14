import { ArrowSquareOut, GithubLogo } from "@phosphor-icons/react/ssr";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRepositoryLinkProps = {
  repository: AssessmentRepositoryView;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A mono link out to the assessment's private GitHub repository. */
export function AssessmentRepositoryLink({
  repository,
}: AssessmentRepositoryLinkProps) {
  return (
    <Button
      asChild
      variant="link"
      className="text-foreground h-auto w-fit max-w-full cursor-pointer items-start justify-start px-0 py-0 font-mono font-normal whitespace-normal has-[>svg]:px-0"
    >
      <a href={repository.htmlUrl} target="_blank" rel="noreferrer">
        <GithubLogo aria-hidden className="mt-0.5 size-4" />
        <span className="min-w-0 break-all">{repository.fullName}</span>
        <ArrowSquareOut aria-hidden className="text-muted-foreground mt-0.5 size-3.5" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </Button>
  );
}
