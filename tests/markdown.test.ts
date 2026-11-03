import { expect, it } from '@jest/globals';
import { parseBlocks, parseSpans } from '../src/lib/markdown';

it('splits text into plain and linked spans', () => {
  expect(parseSpans('a [b c](https://x.org/y?z=1) d [Placeholder]')).toEqual([
    { text: 'a ' },
    { text: 'b c', url: 'https://x.org/y?z=1' },
    { text: ' d [Placeholder]' },
  ]);
});

it('parses headings, bullets and multi-line paragraphs', () => {
  expect(parseBlocks('\n## Title\n\nOne,\ntwo.\n\n- [a](https://a.org)\n- b\n')).toEqual([
    { kind: 'heading', text: 'Title' },
    { kind: 'paragraph', spans: [{ text: 'One,\ntwo.' }] },
    { kind: 'bullet', spans: [{ text: 'a', url: 'https://a.org' }] },
    { kind: 'bullet', spans: [{ text: 'b' }] },
  ]);
});
