import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// One source of truth for the extension table: CodeMirror's own descriptor list,
// matched on the basename so a path's directories never fool the filename regexes.
/** The CodeMirror language name for a path, or null when none is known. */
export function detectLanguageByExtension(path: string): string | null {
  const basename = path.slice(path.lastIndexOf("/") + 1);
  return LanguageDescription.matchFilename(languages, basename)?.name ?? null;
}
