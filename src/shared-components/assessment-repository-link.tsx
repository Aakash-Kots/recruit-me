import { GithubLogo } from "@phosphor-icons/react/ssr";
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

/** A button linking out to the assessment's private GitHub repository. */
export function AssessmentRepositoryLink({
  repository,
}: AssessmentRepositoryLinkProps) {
  return (
    <Button asChild variant="outline" className="w-fit cursor-pointer">
      <a href={repository.htmlUrl} target="_blank" rel="noreferrer">
        <GithubLogo aria-hidden />
        {repository.fullName}
      </a>
    </Button>
  );
}
