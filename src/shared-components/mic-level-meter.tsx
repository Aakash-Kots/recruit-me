"use client";

import { useAudioLevel } from "@/hooks/use-audio-level";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MicLevelMeterProps = {
  stream: MediaStream;
  className?: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A live bar of how loud a stream's microphone is. */
export function MicLevelMeter({ stream, className }: MicLevelMeterProps) {
  const micLevel = useAudioLevel(stream);
  return (
    <div
      role="meter"
      aria-label="Microphone level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(micLevel * 100)}
      className={cn(
        "bg-muted animate-in fade-in h-1.5 max-w-40 flex-1 overflow-hidden rounded-full duration-300 motion-reduce:animate-none",
        className,
      )}
    >
      <div
        className="bg-primary h-full rounded-full transition-[width] duration-75"
        style={{ width: `${micLevel * 100}%` }}
      />
    </div>
  );
}
