import { DAEMON_VERSION } from "./version.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Injected when the web app starts the daemon, so this package never imports
// anything from the app it was copied out of.
const PORT = Number(process.env.WORKBENCH_DAEMON_PORT);

// /////////////////////////////////////////////
/* Server */
// /////////////////////////////////////////////

// The only route for now: the web app polls it to decide when a freshly created
// sandbox is actually able to answer, before it flips the row to running.
Bun.serve({
  port: PORT,
  fetch(request) {
    const { pathname } = new URL(request.url);

    if (request.method === "GET" && pathname === "/health") {
      return Response.json({ data: { daemonVersion: DAEMON_VERSION } });
    }

    return Response.json({ error: { message: "Not found" } }, { status: 404 });
  },
});
