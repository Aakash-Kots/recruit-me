import { RateLimiterRes } from "rate-limiter-flexible";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentActivitySignalSource,
  AssessmentActivityStreamEvent,
} from "@/lib/enums/assessment-activity";
import type { AssessmentActivitySignalListener } from "@/lib/types/assessment-activity";
import { encodeEventStreamFrame } from "@/lib/helpers/event-stream/encode-event-stream-frame";
import { AssessmentActivityStreamAuthFailure } from "../../../server/lib/enums/assessment-activity";
import { assessmentActivityStreamRoutes } from "../../../server/routes/assessment-activity-stream";

// /////////////////////////////////////////////
/* Mocks */
// /////////////////////////////////////////////

const {
  authenticateMock,
  consumeMock,
  subscribeMock,
  unsubscribeMock,
  listeners,
} = vi.hoisted(() => {
  const hoistedUnsubscribe = vi.fn();
  const hoistedListeners: AssessmentActivitySignalListener[] = [];
  return {
    authenticateMock: vi.fn(),
    consumeMock: vi.fn(),
    unsubscribeMock: hoistedUnsubscribe,
    listeners: hoistedListeners,
    subscribeMock: vi.fn(
      ({ onSignal }: { onSignal: AssessmentActivitySignalListener }) => {
        hoistedListeners.push(onSignal);
        return hoistedUnsubscribe;
      },
    ),
  };
});

vi.mock("rate-limiter-flexible", () => ({
  RateLimiterRedis: class {
    consume = consumeMock;
  },
  RateLimiterMemory: class {},
  RateLimiterRes: class {
    msBeforeNext = 30_000;
  },
}));
vi.mock("@/server/redis", () => ({ redis: {} }));
vi.mock("@/server/assessment-activity-bus", () => ({
  subscribeAssessmentActivity: subscribeMock,
}));
vi.mock(
  "../../../server/lib/helpers/assessment-activity/authenticate-activity-stream",
  () => ({ authenticateActivityStream: authenticateMock }),
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const STREAM_PATH = `/${ASSESSMENT_ID}/activity/stream`;
const AUTHORIZED_HEADERS = { Authorization: "Bearer v1.token.signature" };
const STREAMS_TO_ABORT = 100;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function readFrame(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<string> {
  const chunk = await reader.read();
  return new TextDecoder().decode(chunk.value);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assessmentActivityStreamRoutes", () => {
  beforeEach(() => {
    consumeMock.mockReset().mockResolvedValue(undefined);
    subscribeMock.mockClear();
    unsubscribeMock.mockClear();
    listeners.splice(0);
    authenticateMock.mockReset().mockResolvedValue({
      ok: true,
      claims: { assessmentId: ASSESSMENT_ID },
    });
  });

  test("refuses a request with no bearer token", async () => {
    const response = await assessmentActivityStreamRoutes.request(STREAM_PATH);

    expect(response.status).toBe(401);
    expect(authenticateMock).not.toHaveBeenCalled();
  });

  test.each([
    [AssessmentActivityStreamAuthFailure.Unauthorized, 401],
    [AssessmentActivityStreamAuthFailure.Forbidden, 403],
  ])("maps a %s token to %i", async (failure, status) => {
    authenticateMock.mockResolvedValue({ ok: false, failure });

    const response = await assessmentActivityStreamRoutes.request(STREAM_PATH, {
      headers: AUTHORIZED_HEADERS,
    });

    expect(response.status).toBe(status);
    expect(subscribeMock).not.toHaveBeenCalled();
  });

  test("rate-limits reconnects before reading the database", async () => {
    consumeMock.mockRejectedValue(new RateLimiterRes());

    const response = await assessmentActivityStreamRoutes.request(STREAM_PATH, {
      headers: AUTHORIZED_HEADERS,
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(authenticateMock).not.toHaveBeenCalled();
  });

  test("streams ready, then a changed frame for a signal, then releases the listener on abort", async () => {
    const controller = new AbortController();
    const response = await assessmentActivityStreamRoutes.request(STREAM_PATH, {
      headers: AUTHORIZED_HEADERS,
      signal: controller.signal,
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("The stream has no body");

    expect(response.status).toBe(200);
    expect(await readFrame(reader)).toBe(
      encodeEventStreamFrame(AssessmentActivityStreamEvent.Ready, {
        event: AssessmentActivityStreamEvent.Ready,
      }),
    );

    for (const listener of listeners) {
      listener(AssessmentActivitySignalSource.Github);
    }
    expect(await readFrame(reader)).toBe(
      encodeEventStreamFrame(AssessmentActivityStreamEvent.Changed, {
        event: AssessmentActivityStreamEvent.Changed,
        sources: [AssessmentActivitySignalSource.Github],
      }),
    );

    controller.abort();
    await vi.waitFor(() => expect(unsubscribeMock).toHaveBeenCalledOnce());
  });

  test("releases every bus listener when many streams are aborted", async () => {
    const controllers = Array.from(
      { length: STREAMS_TO_ABORT },
      () => new AbortController(),
    );
    await Promise.all(
      controllers.map((controller) =>
        assessmentActivityStreamRoutes.request(STREAM_PATH, {
          headers: AUTHORIZED_HEADERS,
          signal: controller.signal,
        }),
      ),
    );
    await vi.waitFor(() =>
      expect(subscribeMock).toHaveBeenCalledTimes(STREAMS_TO_ABORT),
    );

    for (const controller of controllers) controller.abort();

    await vi.waitFor(() =>
      expect(unsubscribeMock).toHaveBeenCalledTimes(STREAMS_TO_ABORT),
    );
  });
});
