import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mdToHtml } from '../core/md.ts';

const is = (md: string, html: string): void => assert.equal(mdToHtml(md).replace(/\n/g, ''), html);

test('documents as they are written', () => {
  is('# One *two*\n\nThree\nfour', '<h1>One <em>two</em></h1><p>Threefour</p>');
  is('Title\n===\n\n- a\n- b\n  - c\n\n1. x\n2. y', '<h1>Title</h1><ul><li>a</li><li>b<ul><li>c</li></ul></li></ul><ol><li>x</li><li>y</li></ol>');
  is('```c\nint a = 1 < 2;\n\n# no\n```', '<pre data-lang="c"><code>int a = 1 &lt; 2;# no</code></pre>');
  is('> a\n> b\n\nc', '<blockquote><p>ab</p></blockquote><p>c</p>');
  is('| a | b |\n|---|:-:|\n| `x\\|y` | 2 |', '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><code>x|y</code></td><td>2</td></tr></tbody></table>');
  is('- [ ] do\n- [x] done', '<ul><li data-box="">do</li><li data-box="x">done</li></ul>');
  is('see [it](a_b_(c).md "t") and ![p](q.png)', '<p>see <a href="a_b_(c).md">it</a> and <img alt="p" src="q.png"></p>');
  is('snake_case_word, **bold _both_**, 2 < 3 & 4', '<p>snake_case_word, <strong>bold <em>both</em></strong>, 2 &lt; 3 &amp; 4</p>');
  is('$\\alpha = 0.5$ costs $5 or $6', '<p><span class="tex">\\alpha = 0.5</span> costs $5 or $6</p>');
  is('---\ntitle: x\n---\nbody\n\n***', '<p>body</p><hr>');
  is('para\n- not lost\n\nmore\n\n    code', '<p>para</p><ul><li>not lost</li></ul><p>more</p><pre><code>code</code></pre>');
});

test('odd documents do not hang it', () => {
  for (const s of ['*'.repeat(3000), '['.repeat(3000), '`'.repeat(2999), '> '.repeat(500), '- '.repeat(500), '|'.repeat(2000), '$'.repeat(1999), '_a'.repeat(1500), '**a'.repeat(700)]) {
    const t = performance.now();
    mdToHtml(s);
    assert.ok(performance.now() - t < 1500, s.slice(0, 5));
  }
});
