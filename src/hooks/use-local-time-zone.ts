"use client";

import { useEffect, useState } from "react";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Null until the component has mounted: the server has no idea which zone the
// reader is in, so anything derived from it has to wait for hydration or the
// two renders disagree.
/** The reader's IANA time zone, once the browser can be asked. */
export function useLocalTimeZone(): string | null {
  const [timeZone, setTimeZone] = useState<string | null>(null);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  return timeZone;
}
