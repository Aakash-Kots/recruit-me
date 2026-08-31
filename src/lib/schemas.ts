import { z } from "zod/v4";

// /////////////////////////////////////////////
/* Schemas */
// /////////////////////////////////////////////
// All Zod schemas live here. Derive types with `z.infer`; never duplicate a
// schema inline. Group by domain with section dividers as the file grows.
//
// Example (remove once real schemas land):
//
//   export const exampleSchema = z.object({ id: z.string() });
//   export type ExampleInput = z.infer<typeof exampleSchema>;

export const _placeholderSchema = z.object({});
