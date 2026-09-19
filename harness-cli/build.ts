import { join } from "node:path";
import packageJson from "./package.json" with { type: "json" };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLI_ROOT = import.meta.dir;
const OUT_FILE = join(CLI_ROOT, "dist/harness.js");

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// One self-contained file with no `external`: `@/lib` and every dependency it
// pulls (zod, the mapper, redaction) inline, so the published package has no
// `../src` at runtime and `bunx @recruit-me/harness` resolves this bundle alone.
const revision = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], {
  cwd: CLI_ROOT,
});
const shortSha = revision.success
  ? new TextDecoder().decode(revision.stdout).trim()
  : "unknown";

const result = await Bun.build({
  entrypoints: [join(CLI_ROOT, "main.ts")],
  outdir: join(CLI_ROOT, "dist"),
  naming: "harness.js",
  target: "bun",
  // The published file is a bin, so it needs a shebang to run directly under bunx.
  banner: "#!/usr/bin/env bun",
  // Inlined so the CLI reports its build without reading any file at runtime.
  define: {
    "process.env.HARNESS_CLI_VERSION": JSON.stringify(
      `${packageJson.version}+${shortSha}`,
    ),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("The harness CLI bundle failed to build.");
}

const size = Bun.file(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${Math.round(size / 1024)} KB).`);
