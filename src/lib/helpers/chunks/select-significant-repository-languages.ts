import { REPO_LANGUAGE_MIN_BYTE_SHARE } from "@/lib/constants/chunks";
import type { RepositoryLanguageMix } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Byte share, not presence: GitHub reports a config file's worth of YAML the same
// way it reports the language a repository is actually written in.
/** Keep the languages a repository is meaningfully written in, primary first. */
export function selectSignificantRepositoryLanguages(
  repository: RepositoryLanguageMix,
): string[] {
  const totalBytes = repository.languages.reduce(
    (total, entry) => total + entry.byteCount,
    0,
  );
  const significant = repository.languages
    .filter(
      (entry) =>
        totalBytes > 0 &&
        entry.byteCount / totalBytes >= REPO_LANGUAGE_MIN_BYTE_SHARE,
    )
    .map((entry) => entry.language);

  // The primary language always counts, even in a repository dominated by one
  // vendored dependency that would otherwise push it under the floor.
  return repository.primaryLanguage
    ? [...new Set([repository.primaryLanguage, ...significant])]
    : significant;
}
