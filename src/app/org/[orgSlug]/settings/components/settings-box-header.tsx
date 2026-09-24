import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { ListBoxHeader } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsBoxHeaderProps = {
  title: string;
  description: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The header row of a settings box: its title with a line on what it controls. */
export function SettingsBoxHeader({
  title,
  description,
}: SettingsBoxHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex flex-col gap-0.5 py-1.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
    </ListBoxHeader>
  );
}
