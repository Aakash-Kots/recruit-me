import {
  ASSESSMENT_REPOSITORY_NAME_SEPARATOR,
  ASSESSMENT_REPOSITORY_SHORT_ID_LENGTH,
  ASSESSMENT_REPOSITORY_SLUG_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import type { BuildRepositoryNameInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// GitHub repository names allow letters, digits, dashes, underscores, and dots;
// everything else collapses to the separator so the name is always valid.
function slugify(value: string, maxCharacters: number): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ASSESSMENT_REPOSITORY_NAME_SEPARATOR)
    .replace(/^-+|-+$/g, "")
    .slice(0, maxCharacters)
    .replace(/-+$/g, "");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Deterministic from its inputs so a provisioning replay finds the repository it
// already created rather than making a second one, and a human scanning the
// account can read what a repository is.
/** Build the repository name for one assessment: `<brief>-<login>-<short id>`. */
export function buildAssessmentRepositoryName({
  briefTitle,
  candidateLogin,
  assessmentId,
}: BuildRepositoryNameInput): string {
  const brief = slugify(briefTitle, ASSESSMENT_REPOSITORY_SLUG_MAX_CHARACTERS);
  const login = slugify(candidateLogin, candidateLogin.length);
  const shortId = assessmentId
    .replace(/-/g, "")
    .slice(0, ASSESSMENT_REPOSITORY_SHORT_ID_LENGTH);
  return [brief, login, shortId]
    .filter((part) => part.length > 0)
    .join(ASSESSMENT_REPOSITORY_NAME_SEPARATOR);
}
