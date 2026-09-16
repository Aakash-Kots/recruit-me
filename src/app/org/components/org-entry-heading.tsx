// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgEntryHeadingProps = {
  title: string;
  description?: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The centred heading, with an optional muted line, that opens a workspace entry page's column. */
export function OrgEntryHeading({ title, description }: OrgEntryHeadingProps) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <h1 className="text-[22px] font-semibold tracking-tight text-balance">
        {title}
      </h1>
      {description === undefined ? null : (
        <p className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      )}
    </div>
  );
}
