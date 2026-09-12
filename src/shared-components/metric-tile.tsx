import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetricTileProps = {
  label: string;
  value: string;
  detail: string | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shared by the code-shape tiles and the workbench mirror so both read identically;
// nothing here is clickable, since these report rather than navigate.
/** One labelled headline number with an optional line of context beneath it. */
export function MetricTile({ label, value, detail }: MetricTileProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{label}</span>
        <span className="font-mono text-2xl">{value}</span>
        {detail === null ? null : (
          <span className="text-muted-foreground text-xs">{detail}</span>
        )}
      </CardContent>
    </Card>
  );
}
