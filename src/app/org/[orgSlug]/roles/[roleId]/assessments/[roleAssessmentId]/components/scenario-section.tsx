import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScenarioSectionProps = {
  title: string;
  /** Who sees this part of the scenario, or what it is for. */
  description: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One titled part of a job simulation's scenario in the studio. */
export function ScenarioSection({
  title,
  description,
  children,
}: ScenarioSectionProps) {
  return (
    <section className="border-border flex flex-col gap-5 border-t pt-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      </div>
      {children}
    </section>
  );
}
