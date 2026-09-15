import { WORKBENCH_PREVIEW_ALLOWED_HOST_SUFFIX } from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The daemon proxies the forwarded Host to localhost, so these are a fallback
// for a dev server reached directly: bind every interface, and trust the domain.
/** The env a dev server needs so its preview is reachable and its Host accepted. */
export function buildPreviewHostEnv(): Record<string, string> {
  return {
    // A dev server bound to loopback is not forwarded, so a candidate's app must
    // bind every interface; frameworks that read HOST pick this up unprompted.
    HOST: "0.0.0.0",
    // Vite refuses a request whose Host it does not recognise, and the preview
    // arrives on a forwarded subdomain, so its whole domain is trusted here.
    __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: WORKBENCH_PREVIEW_ALLOWED_HOST_SUFFIX,
  };
}
