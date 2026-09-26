import { join } from "node:path";
import packageJson from "./package.json" with { type: "json" };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLI_ROOT = import.meta.dir;
const OUT_FILE = join(CLI_ROOT, "dist/recruit-me.js");
const LOCAL_API_ORIGIN = "http://localhost:4000";

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// A CI build is a release candidate, so a missing origin fails loudly rather than
// publishing a CLI that points candidates at localhost.
const bakedApiOrigin = process.env.RECRUIT_ME_BUILD_API_ORIGIN;
if (!bakedApiOrigin && process.env.CI === "true") {
  throw new Error("RECRUIT_ME_BUILD_API_ORIGIN is required for a CI build.");
}

// One self-contained file with no `external`: `@/lib` and every dependency it
// pulls (zod, the mapper, redaction) inline, so the published package has no
// `../src` at runtime and `npx @recruit-me/cli` resolves this bundle alone.
const revision = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], {
  cwd: CLI_ROOT,
});
const shortSha = revision.success
  ? new TextDecoder().decode(revision.stdout).trim()
  : "unknown";

const result = await Bun.build({
  entrypoints: [join(CLI_ROOT, "main.ts")],
  outdir: join(CLI_ROOT, "dist"),
  naming: "recruit-me.js",
  target: "node",
  // The published file is a bin, so it needs a shebang to run directly under npx.
  banner: "#!/usr/bin/env node",
  // Inlined so the CLI reports its build and reaches its API without reading any
  // file at runtime.
  define: {
    "process.env.RECRUIT_ME_CLI_VERSION": JSON.stringify(
      `${packageJson.version}+${shortSha}`,
    ),
    "process.env.RECRUIT_ME_API_ORIGIN": JSON.stringify(
      bakedApiOrigin || LOCAL_API_ORIGIN,
    ),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("The recruit-me CLI bundle failed to build.");
}

const size = Bun.file(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${Math.round(size / 1024)} KB).`);
