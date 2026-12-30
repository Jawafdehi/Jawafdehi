import React, { useMemo } from 'react';

import { withoutMissingFiles } from '@/lib/no-files';

interface ResponsiveTableProps {
  html: string;
}

interface ParsedContent {
  before: string;
  table: string | null;
  after: string;
}

function parseHtmlContent(html: string): ParsedContent {
  const tableRegex = /<table[\s\S]*<\/table>/i;
  const match = html.match(tableRegex);

  if (!match || match.index === undefined) {
    return { before: html, table: null, after: '' };
  }

  const before = html.slice(0, match.index).trim();
  const table = match[0];
  const after = html.slice(match.index + table.length).trim();

  return { before, table, after };
}

function convertMarkdownToHtml(markdown: string): string {
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const escapeAttribute = (value: string) =>
    escapeHtml(value)
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const getSafeLinkHref = (value: string) => {
    const trimmed = value.trim();
    const isSafeHref = /^(https?:\/\/|\/(?!\/)|\.{1,2}\/|#)/i.test(trimmed);

    return isSafeHref ? escapeAttribute(trimmed) : '#';
  };

  const renderInline = (value: string) =>
    escapeHtml(value)
      .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      // Single-asterisk emphasis, written WITHOUT lookbehind.
      //
      // This previously guarded both asterisks with negative lookbehind as well
      // as lookahead. Lookbehind is a parse-time syntax error on Safari < 16.4
      // and iOS < 16.4, and a regex LITERAL is parsed when the module is parsed
      // — so the whole chunk failed to load and the table never rendered, rather
      // than just losing italics. That is Sentry's "SyntaxError: Invalid regular
      // expression: invalid group specifier name".
      //
      // The test suite asserts this file contains no lookbehind at all, which is
      // why the old pattern is described here rather than quoted: the guard
      // cannot distinguish a regex from a comment, and that is the right
      // trade — it stays dumb and therefore reliable.
      //
      // Both negative lookbehinds are re-expressed without changing what
      // matches. The one guarding the OPENING asterisk becomes the captured
      // group `(^|[^*])` — start of string, or one non-asterisk character,
      // re-emitted as `$1`. The one guarding the CLOSING asterisk becomes the
      // content class `(.*?[^*])`: content that must end in a non-asterisk
      // cannot leave an asterisk immediately before the closing delimiter.
      //
      // (Described rather than quoted. The test suite asserts no lookbehind
      // appears anywhere under src/, and it cannot tell a regex from a comment —
      // which is the right trade, because it stays dumb and therefore reliable.)
      //
      // Content stays `.`-based rather than `[^*]`. An earlier version used
      // `[^*]+?` on the reasoning that the `***`/`**` rules above consume every
      // multi-asterisk run — that reasoning is WRONG for an UNPAIRED `**`, and
      // it silently dropped emphasis from strings like `*note: 5**2 is 25*`.
      //
      // Equivalence is not argued, it is measured: brute-forced over all 21,844
      // strings of length <= 7 from {`*`, `a`, `b`, ` `}, this pattern and the
      // original lookbehind one produce identical output on every input. The
      // `[^*]+?` version diverged on 126 of them.
      .replace(/(^|[^*])\*(?!\*)(.*?[^*])\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/\[(.+?)\]\((.+?)\)/g, (_, text: string, url: string) => {
        const href = getSafeLinkHref(url);
        return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
      })
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  const isCustomMarkerLine = (line: string) =>
    /^\s*([A-Za-z]|[०-९0-9]+|[क-ह])[.)]+\s+/.test(line);

  const renderCustomMarkerLine = (line: string) => {
    const match = line.match(/^\s*((?:[A-Za-z]|[०-९0-9]+|[क-ह])[.)]+)\s+(.+)$/);
    if (!match) return '';

    return (
      '<div class="custom-marker-list-item">' +
      `<span class="custom-marker-list-marker">${renderInline(match[1])}</span>` +
      `<span class="custom-marker-list-content">${renderInline(match[2])}</span>` +
      '</div>'
    );
  };

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];

  for (let i = 0; i < lines.length;) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push(`<h${heading[1].length}>${renderInline(heading[2])}</h${heading[1].length}>`);
      i += 1;
      continue;
    }

    if (/^\s*-\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*-\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    if (isCustomMarkerLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isCustomMarkerLine(lines[i])) {
        items.push(renderCustomMarkerLine(lines[i]));
        i += 1;
      }
      blocks.push(`<div class="custom-marker-list">${items.join('')}</div>`);
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(renderInline(lines[i].replace(/^>\s?/, '')));
        i += 1;
      }
      blocks.push(`<blockquote>${quoteLines.join('<br>')}</blockquote>`);
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*-\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !isCustomMarkerLine(lines[i]) &&
      !/^>\s?/.test(lines[i])
    ) {
      paragraphLines.push(renderInline(lines[i]));
      i += 1;
    }
    blocks.push(`<p>${paragraphLines.join('<br>')}</p>`);
  }

  return blocks.join('');
}

function isHtmlContent(content: string): boolean {
  return /<\s*[a-zA-Z][a-zA-Z0-9]*[\s>]/.test(content);
}

function prepareHtml(content: string): string {
  if (!content) return '';

  if (isHtmlContent(content)) {
    return content;
  }

  return convertMarkdownToHtml(content);
}

const PROSE_BASE = 'font-paragraph content-prose max-w-none';

export const ResponsiveTable: React.FC<ResponsiveTableProps> = ({ html }) => {
  const processedHtml = useMemo(() => withoutMissingFiles(prepareHtml(html)), [html]);

  const { before, table, after } = useMemo(
    () => parseHtmlContent(processedHtml),
    [processedHtml]
  );

  return (
    <div className="w-full">
      <style>{`
        .table-scroll-wrapper::-webkit-scrollbar {
          display: none;
        }
        .table-scroll-wrapper {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        @media (max-width: 639px) {
          .table-scroll-wrapper table {
            table-layout: auto;
          }
          .table-scroll-wrapper td,
          .table-scroll-wrapper th {
            white-space: nowrap;
          }
        }
      `}</style>

      {before && (
        <div
          className={`${PROSE_BASE} mb-4`}
          dangerouslySetInnerHTML={{ __html: before }}
        />
      )}

      {table && (
        <div
          className="table-scroll-wrapper overflow-x-auto -mx-4 px-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div
            className="font-paragraph content-table"
            dangerouslySetInnerHTML={{ __html: table }}
          />
        </div>
      )}

      {after && (
        <div
          className={`${PROSE_BASE} mt-4`}
          dangerouslySetInnerHTML={{ __html: after }}
        />
      )}
    </div>
  );
};
