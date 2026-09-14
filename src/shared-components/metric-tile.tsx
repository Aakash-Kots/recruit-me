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
    <div className="border-border flex flex-col gap-1 border-r border-b px-3.5 py-3">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      {detail === null ? null : (
        <span className="text-muted-foreground text-xs">{detail}</span>
      )}
    </div>
  );
}
