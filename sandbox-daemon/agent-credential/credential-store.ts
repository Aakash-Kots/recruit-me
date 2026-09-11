// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The plaintext token lives only here in the daemon process, never on the wire
// or in a frame; `06` reads it to build the agent's environment.
/** The one in-memory home of a sandbox's Claude token, seeded at boot and set on connect. */
export type CredentialStore = {
  get: () => string | null;
  set: (token: string) => void;
  clear: () => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

/** Create the process-local credential store, optionally seeded from the injected token. */
export function createCredentialStore(seedToken: string | null): CredentialStore {
  let token = seedToken;

  return {
    get: () => token,
    set: (next) => {
      token = next;
    },
    clear: () => {
      token = null;
    },
  };
}
