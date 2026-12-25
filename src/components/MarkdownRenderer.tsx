import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, Download, Share2 } from "lucide-react";
import { sanitizeHttpUrl, useInAppBrowser } from "./InAppBrowserModal";
import { exportCustomTextFile, getCodeBlockExtension } from "../utils/fileGenerator";
import type { SharePayload } from "../utils/shareHelper";

interface CodeBlockProps {
  language?: string;
  value: string;
  onShare?: (payload: SharePayload) => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, value, onShare }) => {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const ext = getCodeBlockExtension(language);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    exportCustomTextFile(`rk-ai-${ext}.${ext}`, value);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 1800);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-line bg-code-bg text-slate-100">
      <div className="flex items-center justify-between border-b border-line bg-code-header px-3.5 py-2 text-xs text-slate-300">
        <span className="font-mono">{language || "code"}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownload}
            title={`Download as .${ext}`}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {downloaded ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Saved .{ext}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>.{ext}</span>
              </>
            )}
          </button>
          {onShare && (
            <button
              type="button"
              onClick={() =>
                onShare({
                  kind: "text",
                  title: `${language || "Code"} Snippet`,
                  text: value,
                  filename: `rk-ai-${ext}.${ext}`,
                })
              }
              title={`Share this ${language || "code"} snippet`}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[14px] leading-relaxed font-mono">
        <code>{value}</code>
      </pre>
    </div>
  );
};

interface MarkdownRendererProps {
  content: string;
  onShare?: (payload: SharePayload) => void;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, onShare }) => {
  const { openLink } = useInAppBrowser();
  return (
    <div className="prose-rk text-[16.5px] leading-[1.68] text-ink break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 text-2xl font-semibold text-ink-strong">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-xl font-semibold text-ink-strong">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1.5 text-lg font-semibold text-ink-strong">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-3 list-disc pl-5 space-y-1.5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-3 list-decimal pl-5 space-y-1.5">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          a: ({ href, children }) => {
            const safe = sanitizeHttpUrl(href);
            if (!safe) return <span className="text-ink-muted">{children}</span>;
            return (
              <a
                href={safe}
                onClick={(e) => {
                  e.preventDefault();
                  openLink(safe, typeof children === "string" ? children : undefined);
                }}
                className="text-accent-text underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                {children}
              </a>
            );
          },
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-xl border border-line bg-surface-raised/60 px-4 py-2.5 text-ink">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-left text-[15px] tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-surface-raised text-ink-strong">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="border-b border-line px-3 py-2 font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-line/70 px-3 py-2">
              {children}
            </td>
          ),
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className || "");
            const raw = String(children).replace(/\n$/, "");
            const isBlock = Boolean(match) || raw.includes("\n");
            if (isBlock) {
              return <CodeBlock language={match?.[1]} value={raw} onShare={onShare} />;
            }
            return (
              <code className="rounded-md bg-code-inline px-1.5 py-0.5 text-[14px] font-mono text-ink-strong">
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
