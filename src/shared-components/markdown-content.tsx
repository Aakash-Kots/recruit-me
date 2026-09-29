import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { MARKDOWN_COMPONENTS } from "@/shared-components/markdown-components";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkdownContentProps = {
  content: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// No "use client" of its own: it renders on the server for authored copy and in
// the browser for agent text arriving by delta. `rehype-raw` is deliberately
// absent, which is what makes a body containing `<script>` render as text.
/** Renders authored Markdown with the app's own type scale. */
export function MarkdownContent({ content }: MarkdownContentProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <Markdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
        {content}
      </Markdown>
    </div>
  );
}
