import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitSectionProps = {
  id: string;
  filePath: string;
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One kit preview section: a title, the file path of the component it demos, then the demo. */
export function KitSection({ id, filePath, title, children }: KitSectionProps) {
  return (
    <section id={id} className="flex scroll-mt-8 flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="font-mono text-xs text-muted-foreground">{filePath}</p>
      </div>
      {children}
    </section>
  );
}
