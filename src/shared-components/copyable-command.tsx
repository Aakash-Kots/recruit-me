"use client";

import { useState } from "react";
import { CheckCircle, Copy } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopyableCommandProps = {
  label: string;
  command: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A read-only command with a copy button. */
export function CopyableCommand({ label, command }: CopyableCommandProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div className="flex items-stretch gap-2">
        <code className="bg-muted flex flex-1 items-center rounded px-2 py-1 font-mono text-xs break-all">
          {command}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 cursor-pointer"
          onClick={handleCopy}
          aria-label={copied ? "Copied" : "Copy command"}
        >
          {copied ? <CheckCircle aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
