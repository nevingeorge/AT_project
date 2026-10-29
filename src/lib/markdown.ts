// A tiny Markdown subset for the info pages (About, Societal issues, Statistics),
// so their text can be edited as plain prose. Blocks are separated by a blank
// line: "## " starts a heading, lines starting "- " are bullets, anything else is
// a paragraph. Links are written [text](https://...).

export type Span = { text: string; url?: string };

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; spans: Span[] }
  | { kind: 'bullet'; spans: Span[] };

export function parseSpans(text: string): Span[] {
  const spans: Span[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
    if (match.index > last) spans.push({ text: text.slice(last, match.index) });
    spans.push({ text: match[1], url: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  return spans;
}

export function parseBlocks(markdown: string): Block[] {
  return markdown
    .trim()
    .split(/\n\s*\n/)
    .flatMap((chunk): Block[] => {
      const lines = chunk.trim().split('\n');
      if (chunk.startsWith('## ')) return [{ kind: 'heading', text: chunk.slice(3).trim() }];
      if (lines.every((line) => line.startsWith('- '))) {
        return lines.map((line) => ({ kind: 'bullet', spans: parseSpans(line.slice(2)) }));
      }
      return [{ kind: 'paragraph', spans: parseSpans(chunk.trim()) }];
    });
}
