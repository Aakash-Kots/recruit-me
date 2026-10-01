"use client";

import { useEffect, useRef, useState } from "react";
import type { VoiceSamplePlayer } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// One element at a time, so starting a sample stops the last; it is paused on
// unmount so a sample never plays on after its page is gone.
/** Plays pre-rendered caller voice samples one at a time, toggling the one that is playing. */
export function useVoiceSamplePlayer(): VoiceSamplePlayer {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  function toggle(sampleUrl: string) {
    audioRef.current?.pause();
    audioRef.current = null;
    if (playingUrl === sampleUrl) {
      setPlayingUrl(null);
      return;
    }
    const audio = new Audio(sampleUrl);
    audio.addEventListener("ended", () => setPlayingUrl(null));
    audio.addEventListener("error", () => setPlayingUrl(null));
    audioRef.current = audio;
    setPlayingUrl(sampleUrl);
    // A blocked or missing file clears the playing state through the error event.
    audio.play().catch(() => setPlayingUrl(null));
  }

  return { playingUrl, toggle };
}
