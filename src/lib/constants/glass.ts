// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The frosted edge every glass control shares: blur, and a top-edge sheen that reads as glass. */
export const GLASS_SURFACE_CLASSES =
  "relative overflow-hidden border backdrop-blur-md before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-glass-highlight before:to-transparent";

// Explicit hover fills beat the Button variants' own, so the tint survives hover in both themes.
/** The turquoise-tinted glass a primary action wears, whether icon-only or labelled. */
export const GLASS_PRIMARY_CLASSES =
  "border-glass-primary-border bg-glass-primary text-glass-primary-foreground shadow-md shadow-glass-primary hover:border-glass-primary-foreground hover:bg-glass-primary hover:text-glass-primary-foreground hover:brightness-110 dark:hover:bg-glass-primary";

/** The neutral glass a secondary action wears. */
export const GLASS_SECONDARY_CLASSES =
  "border-glass-border bg-glass text-muted-foreground shadow-sm hover:border-border hover:bg-glass hover:text-foreground dark:hover:bg-glass";
