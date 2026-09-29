// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Only reached when running from source; a built bundle always has an origin baked in.
const LOCAL_API_ORIGIN = "http://localhost:4000";

// /////////////////////////////////////////////
/* Resolver */
// /////////////////////////////////////////////

// The flag wins so a copied dashboard command is exact; the env var covers tunnels
// and local stacks. `KISMET_API_ORIGIN` is inlined by `build.ts`, so a
// published CLI reaches production without the candidate typing a URL.
/** Pick the API origin: `--api` flag, then `KISMET_API_URL`, then the baked-in value. */
export function resolveApiOrigin(flag: string | undefined): string {
  const origin =
    flag ||
    process.env.KISMET_API_URL ||
    process.env.KISMET_API_ORIGIN ||
    LOCAL_API_ORIGIN;
  return origin.replace(/\/+$/, "");
}
