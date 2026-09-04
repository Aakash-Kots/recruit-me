// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Turn a resume's verbatim URL into something an href can use. The result is
 * never written back: the stored text stays exactly as the candidate wrote it.
 */
export function normalizeResumeUrl(url: string): string {
  const trimmed = url.trim();
  return SCHEME_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;
}
