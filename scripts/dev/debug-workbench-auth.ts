import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { mintWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import { deriveSandboxAccessSecret } from "@/server/services/workbench/helpers";
import { env } from "@/env";
import { parseArgs } from "node:util";

// Exercises the two auth planes against a live daemon: forged/expired/foreign
// access tokens on the socket, and a bad bearer on the Hono daemon API.

type SocketCase = {
  label: string;
  expectedCode: number;
  token: () => Promise<string>;
};

const { values } = parseArgs({
  options: { api: { type: "string" } },
  strict: true,
});

const [row] = await db
  .select()
  .from(assessmentSandbox)
  .where(eq(assessmentSandbox.status, WorkbenchSandboxStatus.Running))
  .orderBy(desc(assessmentSandbox.createdAt))
  .limit(1);

if (row === undefined || row.daemonUrl === null) {
  console.error("No running sandbox with a daemon URL.");
  process.exit(1);
}

const { assessmentId, daemonUrl } = row;
const sandboxId = row.id;
const accessSecret = deriveSandboxAccessSecret(sandboxId);
const userId = "auth-probe";

console.log(`daemon: ${daemonUrl}\n`);

const CASES: SocketCase[] = [
  {
    label: "garbage token",
    expectedCode: 4401,
    token: async () => "v1.not-a-real-token.nope",
  },
  {
    label: "signed with the root secret, not the derived one",
    expectedCode: 4401,
    token: async () =>
      (
        await mintWorkbenchAccessToken({
          assessmentId,
          sandboxId,
          userId,
          accessSecret: env.WORKBENCH_DAEMON_SECRET,
        })
      ).token,
  },
  {
    label: "validly signed but naming another sandbox",
    expectedCode: 4403,
    token: async () =>
      (
        await mintWorkbenchAccessToken({
          assessmentId,
          sandboxId: "some-other-sandbox",
          userId,
          accessSecret,
        })
      ).token,
  },
  {
    label: "validly signed but naming another assessment",
    expectedCode: 4403,
    token: async () =>
      (
        await mintWorkbenchAccessToken({
          assessmentId: "some-other-assessment",
          sandboxId,
          userId,
          accessSecret,
        })
      ).token,
  },
  {
    label: "valid token (control: must stay open)",
    expectedCode: 0,
    token: async () =>
      (await mintWorkbenchAccessToken({ assessmentId, sandboxId, userId, accessSecret }))
        .token,
  },
];

function openSocket(token: string): Promise<string> {
  const url = `${daemonUrl.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`;
  const socket = new WebSocket(url);

  return new Promise((resolve) => {
    // Resolved before `close()` so the client-initiated close does not race the
    // listener and report 1000 as though the daemon had hung up.
    const settle = setTimeout(() => {
      resolve("stayed open for 4s");
      socket.close();
    }, 4000);

    socket.addEventListener("close", (event) => {
      clearTimeout(settle);
      resolve(`closed ${event.code}${event.reason ? ` (${event.reason})` : ""}`);
    });
  });
}

for (const testCase of CASES) {
  const outcome = await openSocket(await testCase.token());
  const passed =
    testCase.expectedCode === 0
      ? outcome.startsWith("stayed open")
      : outcome.startsWith(`closed ${testCase.expectedCode}`);
  console.log(`${passed ? "PASS" : "FAIL"}  ${testCase.label}: ${outcome}`);
}

console.log("\n--- Hono daemon API with a bad bearer");

// The tunnel URL is injected into the Next process by run-dev-stack, so it is
// not in this script's env; it has to be passed in.
const apiBaseUrl = values.api ?? env.WORKBENCH_API_PUBLIC_URL;
if (apiBaseUrl === undefined) {
  console.log("SKIP  pass --api <tunnel-url> (the [tunnel] line from bun run all)");
} else {
  const response = await fetch(`${apiBaseUrl}/api/workbench/daemon/bootstrap`, {
    headers: { Authorization: "Bearer definitely-not-a-daemon-token" },
  });
  console.log(
    `${response.status === 401 ? "PASS" : "FAIL"}  expected 401, got ${response.status}`,
  );
}
