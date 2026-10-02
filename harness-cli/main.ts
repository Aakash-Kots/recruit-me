import { runConnect } from "./commands/connect.ts";
import { runDisconnect } from "./commands/disconnect.ts";
import { runHook } from "./commands/hook.ts";
import { runStatus } from "./commands/status.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The subcommands the CLI dispatches on its first positional argument. */
enum HarnessCommand {
  Connect = "connect",
  Hook = "hook",
  Status = "status",
  Disconnect = "disconnect",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One argv parse: the leading positionals and the recognised `--flag value` pairs. */
type ParsedArgs = {
  positionals: string[];
  flags: Record<string, string>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The token comes before any flag: a bare flag takes the next token as its value.
const USAGE =
  "Usage: telos <connect|status|disconnect> [--assessment <id>] [--api <origin>] [--version]";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Accepts both `--flag value` and `--flag=value`; a bare `--flag` with no value
// stores an empty string, enough for the presence-only flags the commands read.
function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined || !token.startsWith("--")) {
      if (token !== undefined) positionals.push(token);
      continue;
    }
    const [name, inline] = token.slice(2).split(/=(.*)/s);
    if (name === undefined) continue;
    if (inline !== undefined) {
      flags[name] = inline;
      continue;
    }
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[name] = next;
      index += 1;
    } else {
      flags[name] = "";
    }
  }
  return { positionals, flags };
}

// /////////////////////////////////////////////
/* Entrypoint */
// /////////////////////////////////////////////

// The hook path never surfaces a non-zero exit so a failed push can never stall a
// candidate's turn; the interactive commands return their own exit codes.
async function main(): Promise<number> {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const [command, ...rest] = positionals;

  if (flags.version !== undefined || command === "-v") {
    console.log(process.env.TELOS_CLI_VERSION ?? "dev");
    return 0;
  }

  switch (command) {
    case HarnessCommand.Connect:
      return runConnect({ token: rest[0], apiOrigin: flags.api });
    case HarnessCommand.Hook: {
      const assessmentId = flags.assessment;
      if (assessmentId) await runHook(assessmentId);
      return 0;
    }
    case HarnessCommand.Status:
      return runStatus({ assessmentId: flags.assessment || undefined });
    case HarnessCommand.Disconnect:
      return runDisconnect({ assessmentId: flags.assessment || undefined });
    default:
      console.error(USAGE);
      return 1;
  }
}

process.exit(await main());
