"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopyLinkButtonProps = {
  /** The path to copy; the current origin is prepended in the browser. */
  path: string;
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** How long the "Copied" confirmation stays before reverting, in milliseconds. */
const COPIED_FEEDBACK_MS = 2000;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Copies an absolute link for a path and confirms briefly in place. */
export function CopyLinkButton({ path, label }: CopyLinkButtonProps) {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  async function handleCopy() {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setIsCopied(true);
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="cursor-pointer"
      onClick={handleCopy}
    >
      {isCopied ? <Check /> : <Copy />}
      {isCopied ? "Copied" : label}
    </Button>
  );
}
