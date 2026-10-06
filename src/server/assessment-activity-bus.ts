import type Redis from "ioredis";
import {
  toAssessmentActivityChannel,
  fromAssessmentActivityChannel,
} from "@/lib/helpers/assessment-activity/assessment-activity-channel";
import {
  type AssessmentActivitySignal,
  assessmentActivitySignalSchema,
} from "@/lib/schemas";
import type {
  AssessmentActivitySignalListener,
  PublishAssessmentActivitySignalInput,
  SubscribeAssessmentActivityInput,
} from "@/lib/types/assessment-activity";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LOG_PREFIX = "[assessment-activity]";

// One Redis subscription per assessment however many tabs listen; the first
// listener subscribes and the last one out unsubscribes.
const listenersByAssessment = new Map<
  string,
  ReadonlySet<AssessmentActivitySignalListener>
>();

// Created on the first subscribe, so importing this module opens nothing.
let subscriber: Redis | null = null;
let hasLoggedSubscriberError = false;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Call this process's listeners for an assessment, isolating each from the others. */
function notifyListeners({
  assessmentId,
  source,
}: PublishAssessmentActivitySignalInput): void {
  for (const listener of listenersByAssessment.get(assessmentId) ?? []) {
    try {
      listener(source);
    } catch (error) {
      console.error(
        `${LOG_PREFIX} Listener failed for assessment ${assessmentId}:`,
        error,
      );
    }
  }
}

/** Validate a message another process published and hand it to local listeners. */
function deliverPublishedMessage(channel: string, message: string): void {
  const assessmentId = fromAssessmentActivityChannel(channel);
  if (assessmentId === null) return;

  let body: unknown;
  try {
    body = JSON.parse(message);
  } catch {
    body = null;
  }
  const parsed = assessmentActivitySignalSchema.safeParse(body);
  if (!parsed.success) {
    console.warn(`${LOG_PREFIX} Dropped a malformed signal on ${channel}`);
    return;
  }

  notifyListeners({ assessmentId, source: parsed.data.source });
}

/** Log a subscriber failure once per outage, so a Redis-less dev stack stays quiet. */
function logSubscriberError(error: Error): void {
  if (hasLoggedSubscriberError) return;
  hasLoggedSubscriberError = true;
  console.error(
    `${LOG_PREFIX} Redis subscriber unreachable, signals only reach this process: ${error.message || error.name}`,
  );
}

// The shared client refuses commands while disconnected, so under lazyConnect the
// first SUBSCRIBE would fail; queueing lets it land once the socket is up.
/** The process's one subscribe-mode connection, created on first use. */
function getSubscriber(): Redis {
  if (subscriber !== null) return subscriber;

  const created = redis.duplicate({ enableOfflineQueue: true });
  created.on("error", logSubscriberError);
  created.on("ready", () => {
    hasLoggedSubscriberError = false;
  });
  created.on("message", deliverPublishedMessage);
  subscriber = created;

  return created;
}

// /////////////////////////////////////////////
/* Bus */
// /////////////////////////////////////////////

// Local listeners first, so a single-process stack is live with no Redis at all.
// Redis rejections go unlogged: the shared client logs each outage once already.
/** Announce that an assessment's activity changed, without ever failing the caller. */
export async function publishAssessmentActivitySignal({
  assessmentId,
  source,
}: PublishAssessmentActivitySignalInput): Promise<void> {
  notifyListeners({ assessmentId, source });

  const signal: AssessmentActivitySignal = { source };
  try {
    await redis.publish(
      toAssessmentActivityChannel(assessmentId),
      JSON.stringify(signal),
    );
  } catch {
    return;
  }
}

/** Listen for an assessment's signals until the returned function is called. */
export function subscribeAssessmentActivity({
  assessmentId,
  onSignal,
}: SubscribeAssessmentActivityInput): () => void {
  const channel = toAssessmentActivityChannel(assessmentId);
  const existing = listenersByAssessment.get(assessmentId);
  listenersByAssessment.set(
    assessmentId,
    new Set([...(existing ?? []), onSignal]),
  );
  if (existing === undefined) {
    getSubscriber().subscribe(channel).catch(logSubscriberError);
  }

  let isListening = true;

  return () => {
    if (!isListening) return;
    isListening = false;

    const current = listenersByAssessment.get(assessmentId);
    if (current === undefined) return;
    const remaining = new Set(
      [...current].filter((listener) => listener !== onSignal),
    );
    if (remaining.size > 0) {
      listenersByAssessment.set(assessmentId, remaining);
      return;
    }

    listenersByAssessment.delete(assessmentId);
    subscriber?.unsubscribe(channel).catch(logSubscriberError);
  };
}
