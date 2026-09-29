import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import type {
  AgenticDisplayPath,
  ToAgenticDisplayPathInput,
} from "@/lib/types/agentic-profile";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A root of "" or "/" would claim every absolute path, so neither anchors.
function relativeTo(path: string, root: string, prefix: string): string | null {
  const trimmedRoot = root.replace(/\/+$/, "");
  if (trimmedRoot === "") return null;
  if (path === trimmedRoot) return prefix;
  return path.startsWith(`${trimmedRoot}/`)
    ? `${prefix}/${path.slice(trimmedRoot.length + 1)}`
    : null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// "Read .env" stays visible as a behaviour, but a credential file's path shows
// only its basename.
/** Show a machine path project-relative, under `~`, or as a sensitive file's basename. */
export function toAgenticDisplayPath({
  path,
  projectRoot,
  homeDir,
}: ToAgenticDisplayPathInput): AgenticDisplayPath {
  if (isSensitiveFilePath(path)) {
    return { path: path.split("/").at(-1) ?? path, sensitive: true };
  }
  const projectPath = relativeTo(path, projectRoot, ".");
  if (projectPath !== null) {
    return {
      path: projectPath === "." ? "." : projectPath.slice(2),
      sensitive: false,
    };
  }
  return { path: relativeTo(path, homeDir, "~") ?? path, sensitive: false };
}
