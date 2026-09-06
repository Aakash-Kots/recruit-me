"use client";

import { Check, Copy } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopyValueButtonProps = {
  /** Copied verbatim, unlike CopyLinkButton, which prepends the origin. */
  value: string;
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

/** Copies an exact value — a webhook URL, a secret — and confirms in place. */
export function CopyValueButton({ value, label }: CopyValueButtonProps) {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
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
