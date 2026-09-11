import { SandboxProviderKind } from "@/lib/enums/workbench";
import { createE2bSandboxProvider } from "@/server/sandbox/e2b-sandbox-provider";
import type { SandboxProvider } from "@/server/sandbox/sandbox-provider";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One instance per kind, memoized so a request that touches several sandboxes
// does not rebuild the client.
const providers = new Map<SandboxProviderKind, SandboxProvider>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The provider that owns sandboxes of the given kind. */
export function resolveSandboxProvider(
  kind: SandboxProviderKind,
): SandboxProvider {
  const existing = providers.get(kind);
  if (existing !== undefined) return existing;

  const provider = ((): SandboxProvider => {
    switch (kind) {
      case SandboxProviderKind.E2b:
        return createE2bSandboxProvider();
    }
  })();
  providers.set(kind, provider);

  return provider;
}
