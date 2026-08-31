import { vi } from "vitest";

// /////////////////////////////////////////////
/* Setup */
// /////////////////////////////////////////////
// Registered via vitest.config.ts `setupFiles`. Globally mock every infra
// module here so no individual test wires up a real DB/Redis/Storage
// connection. As real mocks are added, register them, e.g.:
//
//   vi.mock("@/server/db/client", () => import("./unit/_mock-db"));
//   vi.mock("@/server/redis", () => import("./unit/_mock-redis"));
//
// Each mock module should export a resetXMocks() to call in beforeEach.

void vi;
