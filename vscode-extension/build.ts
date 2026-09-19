import { join } from "node:path";
import packageJson from "./package.json" with { type: "json" };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXTENSION_ROOT = import.meta.dir;
const OUT_FILE = join(EXTENSION_ROOT, "dist/extension.js");

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// `target: "node"` because the extension host runs Node, not Bun, and `vscode`
// is external because the host injects it; everything under `@/lib` (schemas,
// the queue, redaction) inlines so the published bundle has no `../src`.
const revision = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], {
  cwd: EXTENSION_ROOT,
});
const shortSha = revision.success
  ? new TextDecoder().decode(revision.stdout).trim()
  : "unknown";

const result = await Bun.build({
  entrypoints: [join(EXTENSION_ROOT, "extension.ts")],
  outdir: join(EXTENSION_ROOT, "dist"),
  naming: "extension.js",
  target: "node",
  external: ["vscode"],
  define: {
    "process.env.RECRUIT_ME_EXTENSION_VERSION": JSON.stringify(
      `${packageJson.version}+${shortSha}`,
    ),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("The editor extension bundle failed to build.");
}

const size = Bun.file(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${Math.round(size / 1024)} KB).`);
