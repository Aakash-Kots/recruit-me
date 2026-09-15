import type { Server, ServerWebSocket } from "bun";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Per-connection state a proxied browser socket carries to its upstream. */
type ProxySocketData = {
  /** The path (and query) the browser opened, replayed onto the upstream dial. */
  requestPath: string;
  /** The dev server's socket, opened on `open`; null until then. */
  upstream: WebSocket | null;
  /** Frames the browser sent before the upstream finished connecting. */
  pending: (string | Uint8Array)[];
  /** Set once the browser side closes, so late upstream frames are dropped. */
  closed: boolean;
};

// `duplex` is required to stream a request body through `fetch` but is absent
// from the DOM `RequestInit`, which the daemon's lib targets.
/** A `fetch` init that may stream its body to the upstream dev server. */
type ProxyFetchInit = RequestInit & { duplex?: "half" };

/** One dev server's proxy: the companion listener and the port E2B forwards. */
type ProxyEntry = {
  proxyPort: number;
  server: Server<ProxySocketData>;
};

/** Opens a Host-rewriting proxy per dev-server port so its forwarded preview loads. */
export type PreviewProxyManager = {
  /** Ensure a proxy for `devPort` exists, returning the companion port to link. */
  ensureProxy: (devPort: number) => number;
  /** Tear down `devPort`'s proxy once its dev server is gone. */
  closeProxy: (devPort: number) => void;
  /** The companion ports the watcher must exclude from its `/proc` scan. */
  ownedPorts: () => Set<number>;
  /** Close every proxy, so a graceful shutdown leaves no listener behind. */
  stop: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A dev server rejects the forwarded `*.e2b.app` Host, so every header naming it
// is rewritten to the loopback host the server always trusts.
function rewriteRequestHeaders(headers: Headers, upstreamHost: string): void {
  headers.set("host", upstreamHost);
  // Stripped so the upstream never compresses, which would leave a mismatched
  // Content-Encoding on the streamed-through response.
  headers.delete("accept-encoding");
  if (headers.has("origin")) headers.set("origin", `http://${upstreamHost}`);
  const referer = headers.get("referer");
  if (referer !== null) {
    try {
      const url = new URL(referer);
      url.protocol = "http:";
      url.host = upstreamHost;
      headers.set("referer", url.toString());
    } catch {
      // A malformed referer is left as the browser sent it.
    }
  }
}

// A same-origin redirect points at the loopback host the proxy dialled; made
// relative so the browser resolves it against the public preview origin instead.
function rewriteLocationHeader(headers: Headers, devPort: number): void {
  const location = headers.get("location");
  if (location === null) return;
  for (const host of [`http://localhost:${devPort}`, `http://127.0.0.1:${devPort}`]) {
    if (location.startsWith(host)) {
      headers.set("location", location.slice(host.length) || "/");
      return;
    }
  }
}

// 1005/1006 and other reserved codes cannot be sent on a close frame, so an
// abnormal upstream close is reported to the browser as a server error.
function toSendableCloseCode(code: number): number {
  if (code === 1000 || code === 1001 || (code >= 3000 && code <= 4999)) return code;
  return 1011;
}

// /////////////////////////////////////////////
/* Manager */
// /////////////////////////////////////////////

// One `Bun.serve` per dev port on an OS-assigned companion port (bound
// `0.0.0.0`, so E2B forwards it); the browser links the companion port and the
// proxy rewrites the Host to loopback before forwarding to the dev server.
/** Create the manager that fronts each dev server with a Host-rewriting proxy. */
export function createPreviewProxyManager(): PreviewProxyManager {
  const proxies = new Map<number, ProxyEntry>();

  function startProxyServer(devPort: number): Server<ProxySocketData> {
    const upstreamHost = `localhost:${devPort}`;

    return Bun.serve<ProxySocketData>({
      port: 0,
      hostname: "0.0.0.0",

      async fetch(request, listener) {
        const url = new URL(request.url);

        if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
          const data: ProxySocketData = {
            requestPath: url.pathname + url.search,
            upstream: null,
            pending: [],
            closed: false,
          };
          if (listener.upgrade(request, { data })) return undefined;
          return new Response("Expected a WebSocket upgrade", { status: 426 });
        }

        const headers = new Headers(request.headers);
        rewriteRequestHeaders(headers, upstreamHost);

        // A body is streamed through, so its method drives whether `fetch` needs
        // the half-duplex mode a GET/HEAD must not carry.
        const hasBody = request.method !== "GET" && request.method !== "HEAD";
        const init: ProxyFetchInit = {
          method: request.method,
          headers,
          body: hasBody ? request.body : undefined,
          redirect: "manual",
          ...(hasBody ? { duplex: "half" } : {}),
        };

        let upstream: Response;
        try {
          upstream = await fetch(
            `http://127.0.0.1:${devPort}${url.pathname}${url.search}`,
            init,
          );
        } catch {
          return new Response("Preview target is not reachable.", { status: 502 });
        }

        const responseHeaders = new Headers(upstream.headers);
        rewriteLocationHeader(responseHeaders, devPort);
        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: responseHeaders,
        });
      },

      websocket: {
        open(socket: ServerWebSocket<ProxySocketData>) {
          // Dialled on loopback, so Bun sets a `127.0.0.1` Host the dev server
          // trusts; no header rewrite is needed the way the HTTP path needs one.
          let upstream: WebSocket;
          try {
            upstream = new WebSocket(
              `ws://127.0.0.1:${devPort}${socket.data.requestPath}`,
            );
          } catch {
            socket.close(1011, "Upstream connection failed");
            return;
          }
          upstream.binaryType = "arraybuffer";
          socket.data.upstream = upstream;

          upstream.onopen = () => {
            for (const frame of socket.data.pending) upstream.send(frame);
            socket.data.pending = [];
          };
          upstream.onmessage = (event: MessageEvent) => {
            if (socket.data.closed) return;
            socket.send(event.data as string | ArrayBuffer);
          };
          upstream.onclose = (event: CloseEvent) => {
            if (!socket.data.closed) {
              socket.close(toSendableCloseCode(event.code), event.reason);
            }
          };
          upstream.onerror = () => {
            if (!socket.data.closed) socket.close(1011, "Upstream error");
          };
        },

        message(socket, message) {
          const upstream = socket.data.upstream;
          if (upstream !== null && upstream.readyState === WebSocket.OPEN) {
            upstream.send(message);
          } else {
            socket.data.pending.push(message);
          }
        },

        close(socket) {
          socket.data.closed = true;
          socket.data.upstream?.close();
        },
      },
    });
  }

  return {
    ensureProxy: (devPort) => {
      const existing = proxies.get(devPort);
      if (existing !== undefined) return existing.proxyPort;
      const server = startProxyServer(devPort);
      // A TCP `Bun.serve` always binds a port; `undefined` is only for the
      // unix-socket case this never uses, so narrow it here and fail loudly.
      const proxyPort = server.port;
      if (proxyPort === undefined) {
        server.stop(true);
        throw new Error(`Preview proxy for port ${devPort} bound no port`);
      }
      proxies.set(devPort, { proxyPort, server });
      return proxyPort;
    },

    closeProxy: (devPort) => {
      const entry = proxies.get(devPort);
      if (entry === undefined) return;
      entry.server.stop(true);
      proxies.delete(devPort);
    },

    ownedPorts: () => {
      const ports = new Set<number>();
      for (const entry of proxies.values()) ports.add(entry.proxyPort);
      return ports;
    },

    stop: () => {
      for (const entry of proxies.values()) entry.server.stop(true);
      proxies.clear();
    },
  };
}
