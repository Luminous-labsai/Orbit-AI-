import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseMarkdownBlocks } from '../utils/agentEngine';

interface MarkdownRendererProps {
  content: string;
  citations?: string[];
  onClickCitation?: (source: string) => void;
}

function sanitizeSafeHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function renderInlineMarkdown(
  text: string,
  citations: string[] = [],
  onClickCitation?: (source: string) => void,
  depth = 0
): React.ReactNode[] {
  const tokenRegex =
    /(`[^`\n]+`|(?<!\w)\$(?!\s)[^\$\n]+?(?<!\s)\$(?!\w)|\[[^\]]+\]\([^)\s]+\)|\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|(?<![\w])_(?!\s)[^_\n]+?(?<!\s)_(?![\w])|\[\d+\])/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded-md bg-orbit-pill px-1.5 py-0.5 font-mono text-[12.5px] text-orbit-lavender-text"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const mathMatch = part.match(/^\$(?!\s)(.+?)(?<!\s)\$$/);
    if (mathMatch) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded bg-orbit-pill px-1.5 py-0.5 font-mono text-[12px] font-medium text-orbit-teal"
        >
          {mathMatch[1]}
        </span>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (linkMatch) {
      const [, label, rawUrl] = linkMatch;
      const safeUrl = sanitizeSafeHttpUrl(rawUrl);
      if (safeUrl) {
        return (
          <a
            key={idx}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-orbit-teal underline decoration-orbit-teal/40 underline-offset-2 transition-colors hover:text-orbit-teal-strong"
          >
            {label}
          </a>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }

    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      const inner = part.slice(3, -3);
      return (
        <strong key={idx} className="font-semibold italic text-orbit-ink">
          {depth < 3
            ? renderInlineMarkdown(inner, citations, onClickCitation, depth + 1)
            : inner}
        </strong>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <strong key={idx} className="font-semibold text-orbit-ink">
          {depth < 3
            ? renderInlineMarkdown(inner, citations, onClickCitation, depth + 1)
            : inner}
        </strong>
      );
    }

    if (
      ((part.startsWith('*') && part.endsWith('*')) ||
        (part.startsWith('_') && part.endsWith('_'))) &&
      part.length > 2
    ) {
      const inner = part.slice(1, -1);
      return (
        <em key={idx} className="italic text-orbit-ink-secondary">
          {depth < 3
            ? renderInlineMarkdown(inner, citations, onClickCitation, depth + 1)
            : inner}
        </em>
      );
    }

    if (/^\[\d+\]$/.test(part)) {
      const num = Number(part.slice(1, -1));
      const source = citations[num - 1];
      const mdLink = source?.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mdLink) {
        return (
          <a
            key={idx}
            href={mdLink[2]}
            target="_blank"
            rel="noopener noreferrer"
            title={mdLink[1]}
            className="mx-0.5 inline-flex items-center rounded bg-orbit-lavender px-1.5 py-0.5 text-[11px] font-semibold text-orbit-lavender-text transition-colors hover:bg-orbit-lavender-pill"
          >
            {num}
          </a>
        );
      }
      return (
        <button
          key={idx}
          type="button"
          onClick={() => source && onClickCitation?.(source)}
          title={source ? `Open source: ${source}` : undefined}
          className="mx-0.5 inline-flex cursor-pointer items-center rounded bg-orbit-lavender px-1.5 py-0.5 text-[11px] font-semibold text-orbit-lavender-text transition-colors hover:bg-orbit-lavender-pill"
        >
          {num}
        </button>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // ignore clipboard errors in headless environments
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface-soft">
      <div className="flex items-center justify-between border-b border-orbit-border-soft px-3.5 py-2">
        <span className="font-mono text-[11.5px] font-medium text-orbit-muted">
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-hover"
        >
          {copied ? (
            <Check className="h-3 w-3 text-orbit-teal" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-orbit-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function ScrollableTableWrapper({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const measure = () => {
      setCanScrollRight(
        el.scrollWidth > el.clientWidth + 2 &&
          el.scrollLeft < el.scrollWidth - el.clientWidth - 2
      );
    };

    measure();
    el.addEventListener('scroll', measure, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    window.addEventListener('resize', measure);

    return () => {
      el.removeEventListener('scroll', measure);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <div className="relative my-2 rounded-xl border border-orbit-border bg-orbit-surface">
      {canScrollRight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 z-10 rounded-full border border-orbit-border bg-orbit-surface/95 px-2 py-0.5 text-[10.5px] font-medium text-orbit-muted shadow-xs backdrop-blur-xs"
        >
          Scroll →
        </div>
      )}
      <div ref={scrollRef} className="overflow-x-auto rounded-xl">
        {children}
      </div>
    </div>
  );
}

export function MarkdownRenderer({
  content,
  citations = [],
  onClickCitation,
}: MarkdownRendererProps) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-3 text-[14px] leading-relaxed text-orbit-ink-body">
      {blocks.map((block, index) => {
        if (block.type === 'hr') {
          return <hr key={index} className="my-3 border-t border-orbit-border-soft" />;
        }

        if (block.type === 'heading') {
          if (block.level === 2) {
            return (
              <h2
                key={index}
                className="pt-1 text-[16px] font-semibold text-orbit-ink"
              >
                {renderInlineMarkdown(block.text || '', citations, onClickCitation)}
              </h2>
            );
          }
          return (
            <h3
              key={index}
              className="pt-1 text-[14.5px] font-semibold text-orbit-ink"
            >
              {renderInlineMarkdown(block.text || '', citations, onClickCitation)}
            </h3>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={index}
              className="border-l-2 border-orbit-teal/50 pl-3.5 text-[13.5px] italic text-orbit-ink-secondary"
            >
              {renderInlineMarkdown(block.text || '', citations, onClickCitation)}
            </blockquote>
          );
        }

        if (block.type === 'code') {
          return (
            <CodeBlock
              key={index}
              language={block.language || 'text'}
              code={block.text || ''}
            />
          );
        }

        if (block.type === 'table' && block.headers && block.rows) {
          return (
            <ScrollableTableWrapper key={index}>
              <table className="w-full border-collapse text-left text-[12.5px] sm:text-[13px]">
                <thead className="bg-orbit-surface-soft text-orbit-ink-secondary">
                  <tr>
                    {block.headers.map((h, i) => (
                      <th
                        key={i}
                        className="border-b border-orbit-border-soft px-2.5 py-2 font-semibold sm:px-3.5 sm:py-2.5"
                      >
                        {renderInlineMarkdown(h, citations, onClickCitation)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-orbit-border-subtle">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-orbit-surface-soft/60">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-2.5 py-2 text-orbit-ink-body sm:px-3.5 sm:py-2.5"
                        >
                          {renderInlineMarkdown(cell, citations, onClickCitation)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollableTableWrapper>
          );
        }

        if (block.type === 'list' && block.items) {
          return (
            <ul key={index} className="space-y-1.5 pl-1">
              {block.items.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-orbit-teal" />
                  <span>
                    {renderInlineMarkdown(item, citations, onClickCitation)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered-list' && block.items) {
          return (
            <ol
              key={index}
              start={block.start ?? 1}
              className="list-decimal space-y-1.5 pl-5 text-orbit-ink-body"
            >
              {block.items.map((item, idx) => (
                <li key={idx} className="pl-1">
                  {renderInlineMarkdown(item, citations, onClickCitation)}
                </li>
              ))}
            </ol>
          );
        }

        const lines = (block.text || '').split('\n');
        return (
          <p key={index}>
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineMarkdown(line, citations, onClickCitation)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
