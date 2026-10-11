import type { ThemeRegistration } from "shiki/core";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The language id Shiki draws uncoloured, for anything it has no grammar for. */
export const PLAIN_TEXT_LANGUAGE = "text";

/** The language id Shiki colours a unified diff patch with. */
export const DIFF_LANGUAGE = "diff";

/** The theme's name, as highlighting calls refer to it. */
export const TELOS_SYNTAX_THEME_NAME = "telos";

// Colours are the `--cm-*` palette from globals.css rather than literals, so one
// theme follows light and dark mode, and read code matches the editor's.
/** TextMate scopes mapped onto the app's syntax palette. */
export const TELOS_SYNTAX_THEME: ThemeRegistration = {
  name: TELOS_SYNTAX_THEME_NAME,
  type: "light",
  fg: "var(--foreground)",
  bg: "transparent",
  settings: [
    { settings: { foreground: "var(--foreground)" } },
    {
      scope: ["comment", "punctuation.definition.comment", "string.comment"],
      settings: { foreground: "var(--cm-comment)" },
    },
    {
      scope: [
        "keyword",
        "storage",
        "keyword.operator.new",
        "variable.language",
      ],
      settings: { foreground: "var(--cm-keyword)" },
    },
    {
      scope: ["string", "punctuation.definition.string", "string.regexp"],
      settings: { foreground: "var(--cm-string)" },
    },
    {
      scope: ["constant.numeric", "constant.language", "constant.character"],
      settings: { foreground: "var(--cm-number)" },
    },
    {
      scope: ["entity.name.function", "support.function", "meta.function-call"],
      settings: { foreground: "var(--cm-function)" },
    },
    {
      scope: [
        "entity.name.type",
        "entity.name.class",
        "entity.other.inherited-class",
        "support.type",
        "support.class",
      ],
      settings: { foreground: "var(--cm-type)" },
    },
    {
      scope: [
        "variable.other.property",
        "variable.other.object.property",
        "meta.object-literal.key",
        "support.type.property-name",
      ],
      settings: { foreground: "var(--cm-property)" },
    },
    {
      scope: ["punctuation", "meta.brace", "keyword.operator"],
      settings: { foreground: "var(--cm-punctuation)" },
    },
    {
      scope: ["entity.name.tag", "support.class.component"],
      settings: { foreground: "var(--cm-tag)" },
    },
    {
      scope: ["entity.other.attribute-name"],
      settings: { foreground: "var(--cm-attribute)" },
    },
  ],
};

/** Languages for basenames that carry no usable extension, keyed lowercase. */
export const CODE_LANGUAGE_BY_FILENAME: Readonly<Record<string, string>> = {
  dockerfile: "dockerfile",
  makefile: "makefile",
  gnumakefile: "makefile",
  gemfile: "ruby",
  rakefile: "ruby",
  procfile: "shellscript",
  ".env": "dotenv",
};

/** Common extensions Shiki knows no alias for, mapped to the grammar that reads them. */
export const CODE_LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  h: "c",
  cc: "cpp",
  cxx: "cpp",
  hh: "cpp",
  hpp: "cpp",
  htm: "html",
  svg: "xml",
  ex: "elixir",
  exs: "elixir",
  gradle: "groovy",
  sol: "solidity",
};

/** The opening a quoted fragment is read after when it starts inside a block comment. */
export const BLOCK_COMMENT_CONTEXT = "/**\n";

/** Languages, by id and alias, whose block comments open with `/**`. */
export const BLOCK_COMMENT_LANGUAGES: ReadonlySet<string> = new Set([
  "ts",
  "typescript",
  "tsx",
  "mts",
  "cts",
  "js",
  "javascript",
  "jsx",
  "mjs",
  "cjs",
  "java",
  "kt",
  "kotlin",
  "c",
  "cpp",
  "c++",
  "cs",
  "csharp",
  "go",
  "rs",
  "rust",
  "swift",
  "scala",
  "php",
  "dart",
  "groovy",
  "solidity",
  "css",
  "scss",
  "less",
]);
