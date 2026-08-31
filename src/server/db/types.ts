import type { InferSelectModel } from "drizzle-orm";
import type { user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////
// Row types inferred from the schema. Import these instead of re-deriving.

export type User = InferSelectModel<typeof user>;
