"use client";

import { VideoCameraSlash } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/helpers/common/cn";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CameraSelfViewProps = {
  className?: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mirrored, as a mirror is: an unmirrored self-view reads as someone else moving.
/** The candidate's own camera, muted and mirrored, so they see what is recorded. */
export function CameraSelfView({ className }: CameraSelfViewProps) {
  const cameraStream = useAssessmentRecordingStore((state) => state.cameraStream);
  const videoRef = useRef<HTMLVideoElement>(null);

  // The external system is the video element's media source, which no prop sets.
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) return;
    video.srcObject = cameraStream;
    return () => {
      video.srcObject = null;
    };
  }, [cameraStream]);

  return (
    <div
      className={cn(
        "bg-muted relative aspect-video w-full overflow-hidden rounded-xl",
        className,
      )}
    >
      {cameraStream === null ? (
        <div className="text-muted-foreground flex h-full items-center justify-center gap-2 text-xs">
          <VideoCameraSlash aria-hidden className="size-4" />
          Camera off
        </div>
      ) : (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="Your camera"
          className="size-full -scale-x-100 object-cover"
        />
      )}
    </div>
  );
}
