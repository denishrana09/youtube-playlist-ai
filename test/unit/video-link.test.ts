import assert from 'node:assert/strict';
import { test } from 'node:test';
import { videoIdFromLink } from '../../src/content/video-link.ts';

const cases: [name: string, href: string, expected: string | null][] = [
  ['a plain video', '/watch?v=abc&pp=x', 'abc'],
  ['a video opened from inside a playlist', '/watch?v=abc&list=WL&index=4', 'abc'],
  ['a whole playlist', '/watch?v=abc&list=PL1', null],
  ['a mix', '/watch?v=abc&list=RDabc&start_radio=1', null],
  ['a short', '/shorts/abc', null],
  ['a channel', 'https://www.youtube.com/@someone', null],
];

for (const [name, href, expected] of cases) {
  test(`${name} gives ${expected}`, () => assert.equal(videoIdFromLink(href), expected));
}
