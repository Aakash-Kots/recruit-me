import type { BuildEvalCodeCitationHrefInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The GitHub blob URL of a file at the submitted head, anchored to its lines, or null without a repository. */
export function buildEvalCodeCitationHref({
  repositoryHtmlUrl,
  headSha,
  path,
  lines,
}: BuildEvalCodeCitationHrefInput): string | null {
  if (repositoryHtmlUrl === null) return null;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const blobUrl = `${repositoryHtmlUrl}/blob/${headSha}/${encodedPath}`;
  if (lines === null) return blobUrl;
  return lines.start === lines.end
    ? `${blobUrl}#L${lines.start}`
    : `${blobUrl}#L${lines.start}-L${lines.end}`;
}
