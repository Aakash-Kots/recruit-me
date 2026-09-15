import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetadataSidebarProps = {
  children: ReactNode;
};

type MetadataSectionProps = {
  title: string;
  action?: ReactNode;
  children: ReactNode;
};

type MetadataRowProps = {
  label: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A sidebar of metadata sections stacked with a 1px rule between them. */
export function MetadataSidebar({ children }: MetadataSidebarProps) {
  return <aside className="flex flex-col divide-y divide-border text-sm">{children}</aside>;
}

/** One titled group of metadata rows within a `MetadataSidebar`. */
export function MetadataSection({ title, action, children }: MetadataSectionProps) {
  return (
    <section className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0">
      <h2 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        {title}
        {action}
      </h2>
      {children}
    </section>
  );
}

/** A label/value pair within a `MetadataSection`. */
export function MetadataRow({ label, children }: MetadataRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right text-foreground">{children}</span>
    </div>
  );
}
