// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreBarRow = {
  id: string;
  label: string;
  /** Null when nothing has been scored, which draws an empty track and a dash. */
  score: number | null;
};

type ScoreBarListProps = {
  rows: readonly ScoreBarRow[];
  /** The top of the scale every bar is drawn against. */
  max: number;
  "aria-label": string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Labelled scores as thin bars on a shared scale, one row each, the number at the end. */
export function ScoreBarList({ rows, max, "aria-label": ariaLabel }: ScoreBarListProps) {
  return (
    <dl aria-label={ariaLabel} className="flex flex-col gap-1.5">
      {rows.map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-3">
          <dt className="text-muted-foreground truncate text-xs">{row.label}</dt>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            {row.score === null ? null : (
              <div
                className="bg-primary h-full rounded-full"
                style={{ width: `${Math.min(100, (row.score / max) * 100)}%` }}
              />
            )}
          </div>
          <dd className="text-right font-mono text-xs tabular-nums">
            {row.score === null ? "—" : row.score.toFixed(1)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
