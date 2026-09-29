import { ResumeFileFormat, ResumeParseStatus } from "@/lib/enums/resume";
import { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Largest resume accepted, in bytes. */
export const RESUME_MAX_BYTES = 10_485_760;

/** The same ceiling in the units the rejection message quotes. */
export const RESUME_MAX_MEGABYTES = RESUME_MAX_BYTES / 1_048_576;

// The storage key's extension comes from this map, never from the uploaded
// filename, so a crafted name cannot steer where bytes land.
/** Content types the pipeline accepts, and the format each one denotes. */
export const RESUME_CONTENT_TYPE_FORMATS: Record<string, ResumeFileFormat> = {
  "application/pdf": ResumeFileFormat.Pdf,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ResumeFileFormat.Docx,
};

/** Content types the upload flow advertises and the bucket should enforce. */
export const RESUME_ACCEPTED_CONTENT_TYPES = Object.keys(
  RESUME_CONTENT_TYPE_FORMATS,
);

/** The content type of every resume the revise flow renders and stores. */
export const RESUME_PDF_CONTENT_TYPE = "application/pdf";

/** Extensions offered to the file picker; the real gate is the magic-byte check. */
export const RESUME_ACCEPTED_EXTENSIONS = [".pdf", ".docx"] as const;

/** Characters read from the head of a document to identify its format. */
export const RESUME_SIGNATURE_SAMPLE_BYTES = 4_096;

/**
 * Extracted text is truncated here before it reaches a prompt. A zip bomb or a
 * pathological PDF would otherwise size the request by the attacker's choice.
 */
export const RESUME_EXTRACTED_TEXT_LIMIT = 250_000;

/** Below this, a document has no text layer worth parsing at all. */
export const RESUME_MIN_EXTRACTED_CHARACTERS = 200;

/** Scanned pages carry almost no text layer; this is the strongest fallback signal. */
export const RESUME_MIN_CHARACTERS_PER_PAGE = 200;

/** Replacement and control characters above this share mean a broken encoding. */
export const RESUME_MAX_NON_PRINTABLE_RATIO = 0.02;

/**
 * Share of longer mixed-case words carrying no vowel. English sits near zero;
 * broken glyph mapping sits high. All-caps tokens are excluded because tech
 * resumes legitimately contain HTML, SMTP, and SFTP.
 */
export const RESUME_MAX_VOWELLESS_TOKEN_RATIO = 0.15;

/** Letter-spaced extraction ("H e l l o") shows up as mostly one-character tokens. */
export const RESUME_MAX_SINGLE_CHARACTER_TOKEN_RATIO = 0.25;

/** Attempts a parse run makes before it fails. */
export const RESUME_PARSE_RETRIES = 3;

/** Parse runs executing in parallel across all candidates. */
export const RESUME_PARSE_CONCURRENCY_LIMIT = 5;

/** Lifetime of a signed read URL. Short: resumes are personal documents. */
export const RESUME_SIGNED_URL_TTL_SECONDS = 300;

/** Uploads one candidate may start per window. */
export const RESUME_UPLOAD_RATE_LIMIT = 5;

/** Window the upload rate limit is measured over, in seconds. */
export const RESUME_UPLOAD_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/**
 * Parse errors are truncated before storage: schema-validation messages quote
 * the model's received values, which are resume contents.
 */
export const RESUME_PARSE_ERROR_LIMIT = 300;

/** Display copy for each parse status. */
export const RESUME_PARSE_STATUS_LABELS: Record<ResumeParseStatus, string> = {
  [ResumeParseStatus.Pending]: "Queued",
  [ResumeParseStatus.Extracting]: "Reading document",
  [ResumeParseStatus.Parsing]: "Parsing",
  [ResumeParseStatus.Parsed]: "Ready",
  [ResumeParseStatus.Failed]: "Parse failed",
};

/** Colour of each parse status; a parsed resume is a healthy steady state, so green. */
export const RESUME_PARSE_STATUS_TONES: Record<ResumeParseStatus, StatusTone> = {
  [ResumeParseStatus.Pending]: StatusTone.Gray,
  [ResumeParseStatus.Extracting]: StatusTone.Green,
  [ResumeParseStatus.Parsing]: StatusTone.Green,
  [ResumeParseStatus.Parsed]: StatusTone.Green,
  [ResumeParseStatus.Failed]: StatusTone.Red,
};

/** Parse statuses where work is running right now, shown with a live dot. */
export const RESUME_PARSE_LIVE_STATUSES: readonly ResumeParseStatus[] = [
  ResumeParseStatus.Extracting,
  ResumeParseStatus.Parsing,
];

/**
 * Maps spellings onto one canonical skill name. Verification joins resume
 * skills against GitHub language names, which use GitHub's own spellings, so
 * this is where Golang and Go, and C# and CSharp, are reconciled. Keys are
 * lowercased and whitespace-collapsed; values are already normalized.
 */
export const SKILL_ALIASES: Record<string, string> = {
  golang: "go",
  "go lang": "go",
  "c++": "cpp",
  cplusplus: "cpp",
  "c#": "csharp",
  "c sharp": "csharp",
  "f#": "fsharp",
  ".net": "dotnet",
  "dot net": "dotnet",
  "objective-c": "objectivec",
  objc: "objectivec",
  js: "javascript",
  ts: "typescript",
  "node.js": "nodejs",
  node: "nodejs",
  py: "python",
  "react.js": "react",
  reactjs: "react",
  "vue.js": "vue",
  vuejs: "vue",
  "next.js": "nextjs",
  "ruby on rails": "rails",
  postgres: "postgresql",
  "postgres sql": "postgresql",
  k8s: "kubernetes",
  html5: "html",
  css3: "css",
  "tailwind css": "tailwind",
  tailwindcss: "tailwind",
  "amazon web services": "aws",
  "google cloud": "gcp",
  "google cloud platform": "gcp",
};

/** The Resume page header's meta line, shared by the page and its loading skeleton. */
export const RESUME_PAGE_META =
  "Your experience, skills, and education, read from your latest document.";
