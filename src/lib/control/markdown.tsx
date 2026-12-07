import type { ReactNode } from "react";

/**
 * A small, safe Markdown renderer for project docs.
 *
 * Safety model: the source text is NEVER injected as HTML. The parser
 * below walks the text and builds React elements; every piece of user
 * text is rendered as a React text node, which React escapes. Links
 * are only honoured for https:// URLs. Supported: #–### headings,
 * **bold**, *italic* / _italic_, `inline code`, ``` code fences,
 * - / * bullet lists, 1. numbered lists, > blockquotes, --- rules,
 * [label](https://…) links, paragraphs.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Token order matters: code spans first (their content is literal),
  // then links, then bold, then italic.
  const pattern =
    /(`[^`]+`)|(\[([^\]]+)\]\((https:\/\/[^\s)]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(_([^_]+)_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${i++}`;
    if (match[1]) {
      nodes.push(<code key={key}>{match[1].slice(1, -1)}</code>);
    } else if (match[2]) {
      nodes.push(
        <a key={key} href={match[4]} target="_blank" rel="noreferrer">
          {match[3]}
        </a>
      );
    } else if (match[5]) {
      nodes.push(<strong key={key}>{match[6]}</strong>);
    } else if (match[7]) {
      nodes.push(<em key={key}>{match[8]}</em>);
    } else if (match[9]) {
      nodes.push(<em key={key}>{match[10]}</em>);
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockIndex = 0;
  const key = () => `md-${blockIndex++}`;

  while (i < lines.length) {
    const line = lines[i];

    // Code fence
    if (line.trimStart().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // closing fence (or EOF)
      blocks.push(
        <pre key={key()}>
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Blank line — block separator
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Headings
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const text = renderInline(heading[2], key());
      if (heading[1].length === 1) blocks.push(<h2 key={key()}>{text}</h2>);
      else if (heading[1].length === 2)
        blocks.push(<h3 key={key()}>{text}</h3>);
      else blocks.push(<h4 key={key()}>{text}</h4>);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key()} />);
      i++;
      continue;
    }

    // Blockquote (consecutive > lines)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={key()}>
          {renderInline(quoteLines.join(" "), key())}
        </blockquote>
      );
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={key()}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `${key()}-${itemIndex}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={key()}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `${key()}-${itemIndex}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph: consume until a blank line or another block start.
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trimStart().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(<p key={key()}>{renderInline(paraLines.join(" "), key())}</p>);
  }

  return <>{blocks}</>;
}
