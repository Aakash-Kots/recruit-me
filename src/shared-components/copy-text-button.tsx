"use client";

import { Check, Copy } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopyTextButtonProps = {
  /** What lands on the clipboard, which may differ from anything on screen. */
  text: string;
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COPIED_FEEDBACK_MS = 2000;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A small outline button that copies a string and confirms briefly in place. */
export function CopyTextButton({ text, label }: CopyTextButtonProps) {
  const [isCopied, setIsCopied] = useState(false);

  // The external system is the confirmation timer.
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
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
      {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {isCopied ? "Copied" : label}
    </Button>
  );
}
