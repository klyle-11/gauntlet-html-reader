// The journal knows what was written and kept on a day in other places than on its own page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateOf, dayAt, dayOf, howFar } from '../core/bits.ts';
import { begun, elsewhere, journal } from '../core/elsewhere.ts';
import { Model, type Kind } from '../core/model.ts';

const at = (day: string, h = 0): number => dateOf(day).getTime() + h * 36e5, none = (): boolean => false;
function fresh(): { m: Model; put: (kind: Kind, id: string, fields: object) => void } {
  const m = new Model(); let n = 0;
  return { m, put: (kind, id, fields) => { m.take(`${String(1.7e15 + n++).padStart(16, '0')}-0000-me`, kind, id, fields as never); } };
}

test('what was put on other pages that day is known by page, first where most was put', () => {
  const { m, put } = fresh(), said = (day: string, shut = none as (page: string) => boolean): [string, string[]][] => elsewhere(m, day, shut).map(({ page, lines }) => [page, lines.map((l) => l.id)]);
  for (const [id, name] of [['gears000', 'Gears'], ['mills000', 'Mills']]) put('place', id, { name, pos: 'm', made: 1 });
  put('thing', 'essay000', { kind: 'page', title: 'What a wheel knows', made: 1 });
  const line = (id: string, page: string, day: string, h: number, more: object = {}): void => put('line', id, { page, pos: id.replace(/\W/g, ''), words: id, made: at(day, h), ...more });
  line('own', 'd:2026-12-20', '2026-12-20', 0); line('one', 'l:mills000', '2026-12-20', 1); line('two', 'l:gears000', '2026-12-20', 2); line('three', 't:essay000', '2026-12-20', 3); line('about', 'o:gears000', '2026-12-20', 4);
  line('empty', 'l:gears000', '2026-12-20', 5, { words: '' }); line('later', 'l:gears000', '2026-12-21', -11.9); line('twin', 'l:mills000', '2026-12-20', 6, { words: '', same: 'own' }); line('again', 'l:mills000', '2026-12-20', 7, { words: '', same: 'two' });
  assert.deepEqual(said('2026-12-20'), [['l:gears000', ['two', 'about']], ['l:mills000', ['one']], ['t:essay000', ['three']]]);
  assert.deepEqual(said('2026-12-21'), [['l:gears000', ['later']]], 'a day goes from midnight to midnight');
  assert.deepEqual(said('2026-12-22'), []); assert.deepEqual(journal(m, none), ['2026-12-20', '2026-12-21']);

  // Taken away, brought back, carried to the day itself, begun on another day: it is where it is.
  put('line', 'two', { gone: at('2026-12-22') }); assert.deepEqual(said('2026-12-20'), [['l:mills000', ['one', 'again']], ['t:essay000', ['three']], ['l:gears000', ['about']]], 'where it stands as well, it still is');
  put('line', 'two', { gone: 0 }); put('line', 'one', { page: 'd:2026-12-20' }); assert.deepEqual(said('2026-12-20'), [['l:gears000', ['two', 'about']], ['t:essay000', ['three']]]);
  line('new', 'l:mills000', '2026-12-23', 0); assert.deepEqual(said('2026-12-23'), [['l:mills000', ['new']]]); assert.deepEqual(journal(m, none), ['2026-12-20', '2026-12-21', '2026-12-23']);
  put('line', 'new', { gone: at('2026-12-23') }); assert.deepEqual(said('2026-12-23'), []); assert.deepEqual(journal(m, none), ['2026-12-20', '2026-12-21']);
});

test('nothing is said of a locked document, and a day that holds nothing else is not in the journal', () => {
  const { m, put } = fresh(), shut = (page: string): boolean => page === 't:secret00';
  put('thing', 'secret00', { kind: 'doc', title: 'A diary', made: 1 }); put('line', 'note', { page: 't:secret00', pos: 'm', words: 'Not for everyone', made: at('2026-12-20') });
  assert.deepEqual(journal(m, shut), []); assert.deepEqual(elsewhere(m, '2026-12-20', shut), []); assert.deepEqual([...begun(m, '2026-12-20', shut)], []);
  assert.deepEqual(journal(m, none), ['2026-12-20']); assert.equal(elsewhere(m, '2026-12-20', none).length, 1);
  // One that was begun and left empty is not something that was written.
  put('line', 'blank', { page: 'l:gears000', pos: 'm', words: '', made: at('2026-12-21') }); assert.deepEqual(journal(m, none), ['2026-12-20']);
});

test('the day of a moment, worked out once for each half of a day, is the day it is there: also where the clocks are put back or forward', () => {
  for (let t = new Date(2025, 11, 25).getTime(), end = new Date(2027, 0, 3).getTime(); t < end; t += 11 * 6e4) assert.equal(dayAt(t), dayOf(t), new Date(t).toString());
  for (const t of [0, 1, -1, 1e15]) assert.equal(dayAt(t), dayOf(t));
});

test('beside its date, a day says how far off it is, before today and after it', () => {
  const far = (...days: string[]): string[] => days.map((d) => howFar(d, '2026-12-27'));
  assert.deepEqual(far('2026-12-27', '2026-12-26', '2026-12-21', '2026-12-14', '2026-12-13', '2026-11-28', '2026-10-27', '2026-02-01', '2025-12-27', '2025-06-27', '2024-12-20', '2020-01-01'), ['today', 'yesterday', '6 days ago', '13 days ago', '2 weeks ago', '4 weeks ago', '2 months ago', '11 months ago', 'a year ago', '18 months ago', '2 years ago', '7 years ago']);
  assert.deepEqual(far('2026-12-28', '2026-12-31', '2027-01-17', '2027-12-26'), ['tomorrow', 'in 4 days', 'in 3 weeks', 'in a year']);
});
