import type { BuildEvalCodeCitationHrefInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The GitHub blob URL of a file at the submitted head, or null without a repository. */
export function buildEvalCodeCitationHref({
  repositoryHtmlUrl,
  headSha,
  path,
}: BuildEvalCodeCitationHrefInput): string | null {
  if (repositoryHtmlUrl === null) return null;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `${repositoryHtmlUrl}/blob/${headSha}/${encodedPath}`;
}
