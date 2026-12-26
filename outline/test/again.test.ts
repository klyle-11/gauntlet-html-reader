// Lines that come back: when, how rarely, and which are here today.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, asks, due, until, upcoming } from '../core/again.ts';
import { Model } from '../core/model.ts';

const stamp = (n: number): string => `${String(1_780_000_000_000 + n).padStart(16, '0')}-0000-test`;

test('a line that is known comes ever more rarely; one that is not, tomorrow', () => {
  let l = { back: '', gap: 0, ...asks('2026-12-01') }, day = '2026-12-01';
  const gaps: number[] = [];
  for (let i = 0; i < 6; i++) { day = l.back as string; l = { ...l, ...answer(l, 'later', day) }; gaps.push(l.gap as number); }
  assert.deepEqual(gaps, [3, 8, 20, 50, 125, 313]);
  assert.deepEqual(answer({ back: '2026-12-10', gap: 50 }, 'soon', '2026-12-10'), { back: '2026-12-11', gap: 1 });
  assert.deepEqual(answer({ back: '2026-12-10', gap: 8 }, 'enough', '2026-12-10'), { back: '', gap: 0 });
});

test('one that waited longer than it was asked to and is still known can wait longer still', () => {
  assert.equal(answer({ back: '2026-12-01', gap: 8 }, 'later', '2026-12-13').gap, 35);
});

test('what is here today is what has come back, the longest waiting first, and nothing that was taken away', () => {
  const m = new Model(), put = (id: string, f: Record<string, unknown>, n: number): unknown => m.take(stamp(n), 'line', id, { page: 'd:2026-11-01', words: id, ...f });
  put('late', { back: '2026-12-01', gap: 3 }, 1); put('today', { back: '2026-12-10', gap: 1 }, 2); put('next', { back: '2026-12-12', gap: 1 }, 3); put('gone', { back: '2026-12-02', gap: 1, gone: 5 }, 4); put('never', {}, 5);
  assert.deepEqual(due(m, '2026-12-10').map((l) => l.id), ['late', 'today']);
  assert.equal(upcoming(m, '2026-12-10'), '2026-12-12');
  m.take(stamp(9), 'line', 'late', answer(m.lines.get('late')!, 'enough', '2026-12-10'));
  assert.deepEqual([due(m, '2026-12-10').map((l) => l.id), m.backs.has('late')], [['today'], false]);
  assert.equal(m.take(stamp(10), 'line', 'today', { back: 'soon', gap: -1 }), null);
});

test('when it comes is said the way one would say it', () => {
  assert.deepEqual(['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-20', '2026-12-31', '2027-04-14', '2028-01-02'].map((d) => until(d, '2026-12-10')), ['today', 'tomorrow', 'on Monday', 'next week', 'in 3 weeks', 'in 4 months', 'on 2 January 2028']);
});
