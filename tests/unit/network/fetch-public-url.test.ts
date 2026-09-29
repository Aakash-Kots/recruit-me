import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  PublicFetchContentTypeError,
  PublicFetchHttpError,
  PublicFetchNetworkError,
  PublicFetchRedirectLimitError,
  PublicFetchTooLargeError,
  PublicUrlBlockedError,
} from "@/lib/errors/public-fetch";
import { fetchPublicUrl } from "@/server/lib/network/fetch-public-url";

const lookupMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({ lookup: lookupMock }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_AGENT = "TestBot/1.0";
const HTML = ["text/html"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

function html(body: string): Response {
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=UTF-8" },
  });
}

function requestedUrls(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("fetchPublicUrl", () => {
  beforeEach(() => {
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("returns the body, media type and charset of a 200", async () => {
    fetchMock.mockResolvedValueOnce(html("<p>hi</p>"));
    const response = await fetchPublicUrl({
      url: new URL("https://example.com/"),
      userAgent: USER_AGENT,
      acceptContentTypes: HTML,
    });
    expect(response.status).toBe(200);
    expect(response.contentType).toBe("text/html");
    expect(response.charset).toBe("utf-8");
    expect(new TextDecoder().decode(response.body ?? new Uint8Array())).toBe("<p>hi</p>");
  });

  test("refuses a redirect to the metadata address without sending the second request", async () => {
    fetchMock.mockResolvedValueOnce(redirectTo("http://169.254.169.254/latest/meta-data"));
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
      }),
    ).rejects.toBeInstanceOf(PublicUrlBlockedError);
    expect(requestedUrls()).toEqual(["https://example.com/"]);
  });

  test("resolves a relative Location against the current URL", async () => {
    fetchMock.mockResolvedValueOnce(redirectTo("../team")).mockResolvedValueOnce(html("ok"));
    const response = await fetchPublicUrl({
      url: new URL("https://example.com/about/us"),
      userAgent: USER_AGENT,
      acceptContentTypes: HTML,
    });
    expect(requestedUrls()).toEqual(["https://example.com/about/us", "https://example.com/team"]);
    expect(response.finalUrl.href).toBe("https://example.com/team");
  });

  test("stops after the redirect limit", async () => {
    fetchMock.mockImplementation(async () => redirectTo("/again"));
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
        maxRedirects: 5,
      }),
    ).rejects.toBeInstanceOf(PublicFetchRedirectLimitError);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  test("refuses a content type the caller does not read", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
    );
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
      }),
    ).rejects.toBeInstanceOf(PublicFetchContentTypeError);
  });

  test("cancels a stream that runs past maxBytes", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(new Uint8Array(64)),
      cancel,
    });
    fetchMock.mockResolvedValueOnce(
      new Response(stream, { status: 200, headers: { "content-type": "text/html" } }),
    );
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
        maxBytes: 100,
      }),
    ).rejects.toBeInstanceOf(PublicFetchTooLargeError);
    expect(cancel).toHaveBeenCalled();
  });

  test("refuses a declared Content-Length over maxBytes before reading", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("x", {
        status: 200,
        headers: { "content-type": "text/html", "content-length": "5000" },
      }),
    );
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
        maxBytes: 100,
      }),
    ).rejects.toBeInstanceOf(PublicFetchTooLargeError);
  });

  test("returns a null body on 304", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    const response = await fetchPublicUrl({
      url: new URL("https://example.com/"),
      userAgent: USER_AGENT,
      headers: { "if-none-match": '"abc"' },
      acceptContentTypes: HTML,
    });
    expect(response.status).toBe(304);
    expect(response.body).toBeNull();
  });

  test("reads Retry-After on a 429", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "retry-after": "120" } }),
    );
    const before = Date.now();
    const error = await fetchPublicUrl({
      url: new URL("https://example.com/"),
      userAgent: USER_AGENT,
      acceptContentTypes: HTML,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PublicFetchHttpError);
    const retryAt = (error as PublicFetchHttpError).retryAt;
    expect(retryAt?.getTime()).toBeGreaterThanOrEqual(before + 120_000);
  });

  test("leaves retryAt null on a 404", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const error = await fetchPublicUrl({
      url: new URL("https://example.com/"),
      userAgent: USER_AGENT,
      acceptContentTypes: HTML,
    }).catch((caught: unknown) => caught);
    expect((error as PublicFetchHttpError).status).toBe(404);
    expect((error as PublicFetchHttpError).retryAt).toBeNull();
  });

  test("sends the user agent on every hop and never lets a caller header replace it", async () => {
    fetchMock.mockResolvedValueOnce(redirectTo("/next")).mockResolvedValueOnce(html("ok"));
    await fetchPublicUrl({
      url: new URL("https://example.com/"),
      userAgent: USER_AGENT,
      headers: { "user-agent": "Spoofed/1.0" },
      acceptContentTypes: HTML,
    });
    for (const [, init] of fetchMock.mock.calls) {
      expect((init as RequestInit).headers).toMatchObject({ "user-agent": USER_AGENT });
      expect((init as RequestInit).redirect).toBe("manual");
    }
  });

  test("turns a transport failure into a typed network error", async () => {
    fetchMock.mockRejectedValueOnce(new Error("Unable to connect"));
    await expect(
      fetchPublicUrl({
        url: new URL("https://example.com/"),
        userAgent: USER_AGENT,
        acceptContentTypes: HTML,
      }),
    ).rejects.toBeInstanceOf(PublicFetchNetworkError);
  });
});
