import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitSectionProps = {
  filePath: string;
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One kit preview section: a title, the file path of the component it demos, then the demo. */
export function KitSection({ filePath, title, children }: KitSectionProps) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="font-mono text-xs text-muted-foreground">{filePath}</p>
      </div>
      {children}
    </section>
  );
}
