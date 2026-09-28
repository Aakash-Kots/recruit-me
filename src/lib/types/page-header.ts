import type { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The state a page header leads its meta line with, drawn as a tone dot and a label. */
export type PageHeaderStatus = {
  tone: StatusTone;
  label: string;
};
