import type { ReactNode } from "react";
import { ListBoxRow } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBoxDetailRowProps = {
  label: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A key/value row in a list box: a fixed-width muted label beside its value. */
export function ListBoxDetailRow({ label, children }: ListBoxDetailRowProps) {
  return (
    <ListBoxRow>
      <span className="text-muted-foreground w-28 shrink-0 text-sm">{label}</span>
      <span className="min-w-0 text-sm">{children}</span>
    </ListBoxRow>
  );
}
