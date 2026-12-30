import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Settings } from '../core/home.ts';

test('docking, pin scale, background and both text colours survive restart', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'outline-appearance-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const s = new Settings(dir);
  assert.equal(s.now.pinScale, 1);
  const palette = { paperOn: '#f7e7bd', mineOn: '#113344', theirsOn: '#efffee' };
  for (const side of ['top', 'left', 'bottom', 'right'] as const) {
    s.set({ side, along: .24, pinScale: 1.43, ...palette, looks: [{ ...s.now, ...palette, name: 'Coast' }] });
    const after = new Settings(dir).now;
    assert.equal(after.side, side);
    assert.equal(after.along, .24);
    assert.equal(after.pinScale, 1.43);
    for (const key of ['paperOn', 'mineOn', 'theirsOn'] as const) {
      assert.equal(after[key], palette[key]);
      assert.equal(after.looks[0][key], palette[key]);
    }
  }
  s.set({ pinScale: 20, paperOn: 'invalid' });
  assert.equal(s.now.pinScale, 2);
  assert.equal(s.now.paperOn, '');
});

test('the colours that drift behind the words survive restart, in the look that is worn and in one that was kept; what is not colours is none', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'outline-flow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const s = new Settings(dir), focus = '#ff69b4,#ff1493,#ff6347,#ff4500,#ffa500,#ff8c00,#ff69b4';
  assert.equal(s.now.flow, '');
  s.set({ solid: 0, flow: focus, looks: [{ ...s.now, name: 'Mine', flow: '#00AAFF,#7700ff' }] });
  const after = new Settings(dir).now;
  assert.equal(after.flow, focus);
  assert.equal(after.looks[0].flow, '#00aaff,#7700ff');
  for (const bad of ['#ff69b4', 'red,blue', '#ff69b4,url(x)', Array(9).fill('#ff69b4').join(',')]) { s.set({ flow: bad }); assert.equal(new Settings(dir).now.flow, '', bad); }
});
