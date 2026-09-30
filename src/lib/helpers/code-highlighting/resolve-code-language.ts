import { bundledLanguages } from "shiki/langs";
import {
  CODE_LANGUAGE_BY_EXTENSION,
  CODE_LANGUAGE_BY_FILENAME,
  PLAIN_TEXT_LANGUAGE,
} from "@/lib/constants/code-highlighting";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Shiki's bundle is keyed by ids and aliases alike (`ts`, `py`, `yml`), so a fence
// name or a file extension usually resolves directly.
/** The Shiki language for a fence name or extension, or plain text when none is known. */
export function resolveLanguageFromFence(name: string): string {
  const key = name.toLowerCase();
  if (key in bundledLanguages) return key;
  return CODE_LANGUAGE_BY_EXTENSION[key] ?? PLAIN_TEXT_LANGUAGE;
}

/** The Shiki language for a file path, read from its basename. */
export function resolveLanguageFromPath(path: string): string {
  const basename = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const byFilename = CODE_LANGUAGE_BY_FILENAME[basename];
  if (byFilename !== undefined) return byFilename;

  const dotIndex = basename.lastIndexOf(".");
  if (dotIndex <= 0) return PLAIN_TEXT_LANGUAGE;
  return resolveLanguageFromFence(basename.slice(dotIndex + 1));
}
