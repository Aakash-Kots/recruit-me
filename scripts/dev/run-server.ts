// Validate env before starting the Hono server so a missing var fails fast.
import "../../src/env";

// Bun serves the default export (fetch + port) from the server entry.
export { default } from "../../server/index";
