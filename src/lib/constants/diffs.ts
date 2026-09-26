// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One decision about what is noise in a diff, shared by the workbench diff
// panel and the code-quality eval, so the two never disagree.
/** Directory segments (trailing slash) and exact basenames dropped as generated, vendored or lockfiles. */
export const DIFF_IGNORED_PATHS: readonly string[] = [
  "node_modules/",
  "dist/",
  "build/",
  "out/",
  "target/",
  ".next/",
  ".turbo/",
  ".venv/",
  "__pycache__/",
  "coverage/",
  "vendor/",
  ".git/",
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "go.sum",
  "composer.lock",
  "Gemfile.lock",
];

/** Case-insensitive path suffixes dropped as binary, minified or source maps. */
export const DIFF_IGNORED_SUFFIXES: readonly string[] = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".bmp",
  ".pdf",
  ".zip",
  ".gz",
  ".tar",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".mp4",
  ".mov",
  ".mp3",
  ".wav",
  ".wasm",
  ".class",
  ".jar",
  ".so",
  ".dylib",
  ".dll",
  ".exe",
  ".min.js",
  ".min.css",
  ".map",
];
