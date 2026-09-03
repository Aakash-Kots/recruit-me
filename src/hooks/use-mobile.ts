import { useEffect, useState } from "react";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MOBILE_BREAKPOINT = 768;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Whether the viewport is narrower than the mobile breakpoint, tracked live. */
export function useIsMobile() {
  const [isMobile, setIsMobile] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const handleChange = () => setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    query.addEventListener("change", handleChange);
    handleChange();
    return () => query.removeEventListener("change", handleChange);
  }, []);

  return !!isMobile;
}
