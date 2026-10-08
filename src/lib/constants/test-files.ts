// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Matched against the whole repo-relative path, so a directory rule needs a
// segment boundary: `contest/` and `latest.ts` are not tests.
/** Paths that hold tests, across the languages candidates work in. */
export const TEST_FILE_PATH_PATTERNS: readonly RegExp[] = [
  /(^|\/)__tests__\//,
  /(^|\/)tests?\//,
  /(^|\/)spec\//,
  /\.(test|spec)\.[^/]+$/,
  /(^|\/)test_[^/]*\.py$/,
  /_test\.(py|go)$/,
];

/** A test line that asserts something. */
export const TEST_ASSERTION_PATTERN =
  /\bexpect\s*\(|\bassert[A-Za-z]*\s*[(.\s]|\bt\.(Error|Errorf|Fatal|Fatalf|Fail|FailNow)\s*\(|\.should\b|\bshould\./;

/** A test line that skips, disables or defers a test. */
export const TEST_SKIP_PATTERN =
  /\.(skip|todo)\s*\(|\b(xit|xdescribe|xtest)\s*\(|@pytest\.mark\.(skip|skipif|xfail)\b|\bt\.Skip(f|Now)?\s*\(|@Disabled\b|@Ignore\b|\bpytest\.skip\s*\(/;
