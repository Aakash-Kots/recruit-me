import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { toAssessmentActivityChannel } from "@/lib/helpers/assessment-activity/assessment-activity-channel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentActivityBus = typeof import("@/server/assessment-activity-bus");

// /////////////////////////////////////////////
/* Mocks */
// /////////////////////////////////////////////

const { publishMock, duplicateMock, subscriber } = await vi.hoisted(
  async () => {
    const { EventEmitter } = await import("node:events");
    const hoistedSubscriber = Object.assign(new EventEmitter(), {
      subscribe: vi.fn(() => Promise.resolve(1)),
      unsubscribe: vi.fn(() => Promise.resolve(0)),
    });
    return {
      publishMock: vi.fn(),
      duplicateMock: vi.fn(() => hoistedSubscriber),
      subscriber: hoistedSubscriber,
    };
  },
);

vi.mock("@/server/redis", () => ({
  redis: { publish: publishMock, duplicate: duplicateMock },
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const OTHER_ASSESSMENT_ID = "asm_2";
const CHANNEL = toAssessmentActivityChannel(ASSESSMENT_ID);
const { Github, Harness } = AssessmentActivitySignalSource;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assessment activity bus", () => {
  let bus: AssessmentActivityBus;

  beforeEach(async () => {
    vi.resetModules();
    publishMock.mockReset().mockResolvedValue(1);
    duplicateMock.mockClear();
    subscriber.removeAllListeners();
    subscriber.subscribe.mockClear();
    subscriber.unsubscribe.mockClear();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    bus = await import("@/server/assessment-activity-bus");
  });

  test("opens no subscriber connection until something subscribes", () => {
    expect(duplicateMock).not.toHaveBeenCalled();
  });

  test("delivers a publish to this process's listeners and to Redis", async () => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({ assessmentId: ASSESSMENT_ID, onSignal });

    await bus.publishAssessmentActivitySignal({
      assessmentId: ASSESSMENT_ID,
      source: Harness,
    });

    expect(onSignal).toHaveBeenCalledExactlyOnceWith(Harness);
    expect(publishMock).toHaveBeenCalledExactlyOnceWith(
      CHANNEL,
      JSON.stringify({ source: Harness }),
    );
  });

  test("does not deliver to another assessment's listeners", async () => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({
      assessmentId: OTHER_ASSESSMENT_ID,
      onSignal,
    });

    await bus.publishAssessmentActivitySignal({
      assessmentId: ASSESSMENT_ID,
      source: Github,
    });

    expect(onSignal).not.toHaveBeenCalled();
  });

  test("resolves rather than rejecting when Redis refuses the publish", async () => {
    publishMock.mockRejectedValue(new Error("Stream isn't writeable"));

    await expect(
      bus.publishAssessmentActivitySignal({
        assessmentId: ASSESSMENT_ID,
        source: Github,
      }),
    ).resolves.toBeUndefined();
  });

  test("isolates a throwing listener from the others", async () => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({
      assessmentId: ASSESSMENT_ID,
      onSignal: () => {
        throw new Error("boom");
      },
    });
    bus.subscribeAssessmentActivity({ assessmentId: ASSESSMENT_ID, onSignal });

    await bus.publishAssessmentActivitySignal({
      assessmentId: ASSESSMENT_ID,
      source: Harness,
    });

    expect(onSignal).toHaveBeenCalledOnce();
  });

  test("shares one Redis subscription and unsubscribes when the last listener leaves", () => {
    const unsubscribeFirst = bus.subscribeAssessmentActivity({
      assessmentId: ASSESSMENT_ID,
      onSignal: vi.fn(),
    });
    const unsubscribeSecond = bus.subscribeAssessmentActivity({
      assessmentId: ASSESSMENT_ID,
      onSignal: vi.fn(),
    });

    expect(duplicateMock).toHaveBeenCalledOnce();
    expect(subscriber.subscribe).toHaveBeenCalledExactlyOnceWith(CHANNEL);

    unsubscribeFirst();
    unsubscribeFirst();
    expect(subscriber.unsubscribe).not.toHaveBeenCalled();

    unsubscribeSecond();
    expect(subscriber.unsubscribe).toHaveBeenCalledExactlyOnceWith(CHANNEL);
  });

  test("resubscribes after every listener left and a new one arrives", () => {
    bus.subscribeAssessmentActivity({
      assessmentId: ASSESSMENT_ID,
      onSignal: vi.fn(),
    })();
    bus.subscribeAssessmentActivity({
      assessmentId: ASSESSMENT_ID,
      onSignal: vi.fn(),
    });

    expect(subscriber.subscribe).toHaveBeenCalledTimes(2);
  });

  test("hands a message from another process to local listeners", () => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({ assessmentId: ASSESSMENT_ID, onSignal });

    subscriber.emit("message", CHANNEL, JSON.stringify({ source: Github }));

    expect(onSignal).toHaveBeenCalledExactlyOnceWith(Github);
  });

  test.each([
    ["unparseable JSON", "{not json"],
    ["an unknown source", JSON.stringify({ source: "carrier-pigeon" })],
  ])("drops a message with %s", (_label, message) => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({ assessmentId: ASSESSMENT_ID, onSignal });

    subscriber.emit("message", CHANNEL, message);

    expect(onSignal).not.toHaveBeenCalled();
  });

  test("ignores a message on a channel that is not an activity channel", () => {
    const onSignal = vi.fn();
    bus.subscribeAssessmentActivity({ assessmentId: ASSESSMENT_ID, onSignal });

    subscriber.emit(
      "message",
      "other:asm_1",
      JSON.stringify({ source: Github }),
    );

    expect(onSignal).not.toHaveBeenCalled();
  });
});
