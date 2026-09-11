import type { ITheme } from "@xterm/xterm";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The token behind each `ITheme` key, so adding a colour is one line here and
// nothing can silently fall back to xterm's dark-background defaults.
const THEME_TOKENS: Readonly<Partial<Record<keyof ITheme & string, string>>> = {
  background: "--terminal-background",
  foreground: "--terminal-foreground",
  cursor: "--terminal-cursor",
  cursorAccent: "--terminal-cursor-accent",
  selectionBackground: "--terminal-selection",
  selectionForeground: "--terminal-selection-foreground",
  selectionInactiveBackground: "--terminal-selection-inactive",
  black: "--terminal-ansi-black",
  red: "--terminal-ansi-red",
  green: "--terminal-ansi-green",
  yellow: "--terminal-ansi-yellow",
  blue: "--terminal-ansi-blue",
  magenta: "--terminal-ansi-magenta",
  cyan: "--terminal-ansi-cyan",
  white: "--terminal-ansi-white",
  brightBlack: "--terminal-ansi-bright-black",
  brightRed: "--terminal-ansi-bright-red",
  brightGreen: "--terminal-ansi-bright-green",
  brightYellow: "--terminal-ansi-bright-yellow",
  brightBlue: "--terminal-ansi-bright-blue",
  brightMagenta: "--terminal-ansi-bright-magenta",
  brightCyan: "--terminal-ansi-bright-cyan",
  brightWhite: "--terminal-ansi-bright-white",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// xterm's colour parser reads only hex and rgb(), and the design tokens are
// `oklch(...)`, so the browser's own colour engine does the conversion.
/** One CSS colour as the `#rrggbb` xterm can read, or null when it did not parse. */
function toHexColor(value: string): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) return null;

  // An invalid `fillStyle` is ignored by spec, so the seed is what survives a
  // token the browser cannot parse — and a black square is detectable below.
  context.fillStyle = "#000000";
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);

  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  if (red === undefined || green === undefined || blue === undefined)
    return null;

  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

// /////////////////////////////////////////////
/* Theme */
// /////////////////////////////////////////////

/** The `ITheme` the app's tokens resolve to, or null when they are not readable yet. */
export function toTerminalTheme(probeElement: HTMLElement): ITheme | null {
  const styles = getComputedStyle(probeElement);
  const entries: [string, string][] = [];

  for (const [key, token] of Object.entries(THEME_TOKENS)) {
    const color = toHexColor(styles.getPropertyValue(token).trim());
    if (color === null) return null;

    entries.push([key, color]);
  }

  const theme: ITheme = Object.fromEntries(entries);

  // Black on black is what an unparsed `oklch()` looks like, and xterm's own
  // defaults are far better than an unreadable terminal.
  return theme.background === theme.foreground ? null : theme;
}
