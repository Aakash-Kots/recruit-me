"use client";

import { useEffect } from "react";
import {
  ASSESSMENT_RECORDING_ALERT_REMINDER_MS,
  ASSESSMENT_RECORDING_ALERT_TONE_MS,
  ASSESSMENT_RECORDING_ALERT_TONES_HZ,
  ASSESSMENT_RECORDING_INTERRUPTION_TITLES,
} from "@/lib/constants/assessment-recordings";
import {
  type AssessmentRecordingEndReason,
  NotificationPermissionState,
} from "@/lib/enums/assessment-recordings";
import { playChime } from "@/lib/helpers/common/play-chime";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseRecordingInterruptionAlertsInput = {
  assessmentId: string;
  /** Why the take was cut short, or null while nothing needs the candidate back. */
  interruption: AssessmentRecordingEndReason | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INTERRUPTED_TITLE_PREFIX = "⚠ Recording stopped · ";

const INTERRUPTION_NOTIFICATION_BODY =
  "Return to your assessment tab to resume. The clock is still running.";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external systems are the Notifications API, Web Audio, the tab title and
// the reminder timer. The resume gate only shows on this page, so a candidate
// working in another app is called back until they resume.
/** Chime, notify and flag the tab title while a take is cut short, repeating until it resumes. */
export function useRecordingInterruptionAlerts({
  assessmentId,
  interruption,
}: UseRecordingInterruptionAlertsInput): void {
  useEffect(() => {
    if (interruption === null) return;
    const originalTitle = document.title;
    document.title = `${INTERRUPTED_TITLE_PREFIX}${originalTitle}`;
    let openNotification: Notification | null = null;

    // A candidate already looking at the page sees the resume gate.
    const alertCandidate = () => {
      if (document.hasFocus()) return;
      const { alertAudioContext } = useAssessmentRecordingStore.getState();
      if (alertAudioContext !== null) {
        void alertAudioContext
          .resume()
          .then(() =>
            playChime({
              audioContext: alertAudioContext,
              tonesHz: ASSESSMENT_RECORDING_ALERT_TONES_HZ,
              toneMs: ASSESSMENT_RECORDING_ALERT_TONE_MS,
            }),
          )
          .catch(() => null);
      }
      if (
        typeof Notification === "undefined" ||
        Notification.permission !== NotificationPermissionState.Granted
      ) {
        return;
      }
      openNotification?.close();
      const notification = new Notification(
        ASSESSMENT_RECORDING_INTERRUPTION_TITLES[interruption],
        {
          body: INTERRUPTION_NOTIFICATION_BODY,
          tag: `assessment-recording-${assessmentId}`,
          requireInteraction: true,
        },
      );
      notification.addEventListener("click", () => {
        window.focus();
        notification.close();
      });
      openNotification = notification;
    };

    alertCandidate();
    const reminderId = window.setInterval(
      alertCandidate,
      ASSESSMENT_RECORDING_ALERT_REMINDER_MS,
    );
    return () => {
      window.clearInterval(reminderId);
      openNotification?.close();
      document.title = originalTitle;
    };
  }, [assessmentId, interruption]);
}
