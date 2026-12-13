import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/contrib/mhchem";
import { Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { normalizeStudyMarkdown } from "@/lib/study-markdown";
import { parseStudyDiagram } from "../../supabase/functions/_shared/study-diagram";
import { StudyDiagram } from "./StudyDiagram";

function CodeBlock({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-3 overflow-hidden rounded-xl border border-primary/10">
      <div className="flex items-center justify-between border-b border-primary/10 bg-primary/8 px-4 py-2">
        <span className="font-mono text-[11px] text-primary/70">{lang || "code"}</span>
        <button
          type="button"
          aria-label="Copy code"
          onClick={() => {
            navigator.clipboard
              .writeText(content)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
              .catch(() => toast.error("Failed to copy to clipboard"));
          }}
          className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-words bg-muted/20 p-4 font-mono text-xs leading-relaxed">
        <code>{content}</code>
      </pre>
    </div>
  );
}

export function MarkdownContent({
  content,
  isStreaming = false,
  className,
}: {
  content: string;
  isStreaming?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "markdown-content min-w-0 max-w-full",
        isStreaming && "streaming-cursor",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: "ignore", trust: false, throwOnError: false }]]}
        skipHtml
        components={{
          p: ({ children }) => <p className="mb-2 whitespace-pre-line last:mb-0">{children}</p>,
          h1: ({ children }) => <h2 className="mb-2 mt-4 text-lg font-bold">{children}</h2>,
          h2: ({ children }) => <h3 className="mb-1.5 mt-4 text-base font-bold">{children}</h3>,
          h3: ({ children }) => <h4 className="mb-1.5 mt-4 text-sm font-semibold">{children}</h4>,
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground">{children}</strong>
          ),
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children, start }) => (
            <ol start={start} className="my-2 list-decimal space-y-1 pl-5">
              {children}
            </ol>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-primary/40 pl-3 text-muted-foreground">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          a: ({ children, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-3 max-w-full overflow-x-auto">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-border p-2 text-left font-semibold">{children}</th>
          ),
          td: ({ children }) => <td className="border border-border p-2">{children}</td>,
          img: ({ alt }) => (
            <span className="text-muted-foreground">{alt || "Image unavailable"}</span>
          ),
          pre: ({ node, children }) => {
            const code = node?.children[0];
            if (code?.type !== "element" || code.tagName !== "code") return <pre>{children}</pre>;
            const classes = code.properties.className;
            const lang =
              (Array.isArray(classes) ? classes.join(" ") : String(classes ?? "")).match(
                /language-([^\s]+)/,
              )?.[1] ?? "";
            const text = code.children
              .map((child) => (child.type === "text" ? child.value : ""))
              .join("")
              .replace(/\n$/, "");
            if (lang === "diagram" || lang === "molecule") {
              try {
                return <StudyDiagram diagram={parseStudyDiagram(JSON.parse(text))} />;
              } catch {
                return (
                  <p className="my-2 text-sm text-muted-foreground" role="status">
                    {isStreaming
                      ? "Drawing diagram…"
                      : "This diagram could not be displayed. Please ask for it again."}
                  </p>
                );
              }
            }
            return <CodeBlock lang={lang} content={text} />;
          },
          code: ({ node: _node, className, children, ...props }) => (
            <code
              {...props}
              className={cn("rounded bg-primary/10 px-1 py-0.5 font-mono text-xs", className)}
            >
              {children}
            </code>
          ),
        }}
      >
        {normalizeStudyMarkdown(content)}
      </ReactMarkdown>
    </div>
  );
}
