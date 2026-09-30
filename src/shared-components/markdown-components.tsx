import type { ReactNode } from "react";
import type { Components, ExtraProps } from "react-markdown";
import { MarkdownCodeBlock } from "@/shared-components/markdown-code-block";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkdownLinkProps = {
  href?: string;
  children?: ReactNode;
};

type MarkdownNode = NonNullable<ExtraProps["node"]>;

type FencedCode = {
  code: string;
  fence: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FENCE_CLASS_PREFIX = "language-";

// Shared so authored copy and a streamed answer read in exactly the same type
// scale and spacing, whichever renderer draws them.
/** The app's element styles for rendered Markdown. */
export const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="text-lg font-semibold tracking-tight">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-base font-semibold tracking-tight">{children}</h2>
  ),
  h3: ({ children }) => <h3 className="text-sm font-semibold">{children}</h3>,
  p: ({ children }) => <p className="text-pretty">{children}</p>,
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>
  ),
  li: ({ children }) => <li className="text-pretty">{children}</li>,
  code: ({ children }) => (
    <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">
      {children}
    </code>
  ),
  pre: ({ node, children }) => {
    if (node === undefined) {
      return (
        <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">
          {children}
        </pre>
      );
    }
    const { code, fence } = readFencedCode(node);
    return <MarkdownCodeBlock code={code} fence={fence} />;
  },
  a: MarkdownLink,
  blockquote: ({ children }) => (
    <blockquote className="text-muted-foreground border-l-2 pl-3">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b px-2 py-1 font-medium">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-b px-2 py-1 align-top">{children}</td>
  ),
  hr: () => <hr className="border-border" />,
  strong: ({ children }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readNodeText(node: MarkdownNode["children"][number]): string {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return "";
  return node.children.map(readNodeText).join("");
}

// Read from the syntax tree rather than the rendered children, which by now are
// the `code` override's element, not the fence's text and info string.
function readFencedCode(node: MarkdownNode): FencedCode {
  const codeElement = node.children.find(
    (child) => child.type === "element" && child.tagName === "code",
  );
  const classNames =
    codeElement?.type === "element" &&
    Array.isArray(codeElement.properties.className)
      ? codeElement.properties.className
      : [];
  const fenceClass = classNames.find(
    (name) => typeof name === "string" && name.startsWith(FENCE_CLASS_PREFIX),
  );

  return {
    code: (codeElement === undefined ? "" : readNodeText(codeElement)).replace(
      /\n$/,
      "",
    ),
    fence:
      typeof fenceClass === "string"
        ? fenceClass.slice(FENCE_CLASS_PREFIX.length)
        : null,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A Markdown link in the app's style, opened in a new tab. */
export function MarkdownLink({ href, children }: MarkdownLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary cursor-pointer underline underline-offset-4"
    >
      {children}
    </a>
  );
}
