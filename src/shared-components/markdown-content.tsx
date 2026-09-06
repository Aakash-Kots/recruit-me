import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkdownContentProps = {
  content: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A server component on purpose: react-markdown needs no client state, so the
// parser never reaches the browser bundle. `rehype-raw` is deliberately absent,
// which is what makes a body containing `<script>` render as visible text.
/** Renders authored Markdown with the app's own type scale. */
export function MarkdownContent({ content }: MarkdownContentProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold tracking-tight">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold tracking-tight">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold">{children}</h3>
          ),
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
          pre: ({ children }) => (
            <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">
              {children}
            </pre>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary cursor-pointer underline underline-offset-4"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="text-muted-foreground border-l-2 pl-3">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                {children}
              </table>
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
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
