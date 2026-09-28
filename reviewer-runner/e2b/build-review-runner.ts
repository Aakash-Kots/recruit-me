import { join } from "node:path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RUNNER_ROOT = join(import.meta.dir, "..");
const OUT_FILE = join(RUNNER_ROOT, "dist/runner.js");

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// One file, so the template copies the runner without its node_modules; the
// OpenCode binary it drives is installed separately at the SDK's version.
const result = await Bun.build({
  entrypoints: [join(RUNNER_ROOT, "index.ts")],
  outdir: join(RUNNER_ROOT, "dist"),
  naming: "runner.js",
  target: "bun",
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("The reviewer runner bundle failed to build.");
}

const size = Bun.file(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${Math.round(size / 1024)} KB).`);
