// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Deliberately import-free: src/middleware.ts runs on the Edge runtime and may
// not pull anything that reaches a Node built-in.
/** Application route paths referenced by links, redirects, and OAuth callbacks. */
export enum AppRoute {
  Landing = "/",
  Login = "/login",
  Signup = "/signup",
  Dashboard = "/dashboard",
  /** Nested under Dashboard, so the existing protected prefix already gates it. */
  Search = "/dashboard/search",
}
