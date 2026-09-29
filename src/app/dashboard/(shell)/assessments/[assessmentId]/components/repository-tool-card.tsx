"use client";

import { ArrowSquareOut, GithubLogo, Warning } from "@phosphor-icons/react";
import { WorkToolCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/work-tool-card";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { CopyTextButton } from "@/shared-components/copy-text-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RepositoryToolCardProps = {
  repository: AssessmentRepositoryView;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A provisioned repository has not had its collaborator invite accepted yet, so
// the candidate cannot push until they accept it on GitHub.
/** The rail card for the candidate's private repository: open it or copy its clone command. */
export function RepositoryToolCard({ repository }: RepositoryToolCardProps) {
  const isAwaitingInvite =
    repository.status === AssessmentRepositoryStatus.Provisioned;

  return (
    <WorkToolCard
      icon={GithubLogo}
      title="Repository"
      status={
        <div className="flex flex-col gap-1">
          <span className="text-foreground truncate font-mono text-xs">
            {repository.fullName}
          </span>
          {isAwaitingInvite ? (
            <span className="flex items-center gap-1.5 text-xs">
              <Warning aria-hidden className="text-status-amber size-3.5" />
              Accept the GitHub invite first
            </span>
          ) : null}
        </div>
      }
    >
      <Button asChild variant="outline" size="sm" className="cursor-pointer">
        <a href={repository.htmlUrl} target="_blank" rel="noreferrer">
          <ArrowSquareOut aria-hidden />
          Open
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </Button>
      <CopyTextButton
        text={`git clone ${repository.htmlUrl}.git`}
        label="Copy clone"
      />
    </WorkToolCard>
  );
}
