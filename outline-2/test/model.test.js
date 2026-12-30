import { test } from 'node:test'
import assert from 'node:assert/strict'
import { index, insert, make, parse, samples, subtree } from '../model.js'
import { complete, inMode, levels, lowestContrast } from '../levels.js'

test('Markdown retains ordering, task state, code indentation, media and provenance', () => {
  const rows = parse(
    '# Trial\n- [x] bring paper\n  - fold\n> white\n```js\n  x++\n```\nhttps://host/image.webp?a=2',
    'field.md',
  )
  assert.deepEqual(
    rows.map((r) => r.depth),
    [0, 1, 2, 1, 1, 1],
  )
  assert.deepEqual(
    rows.map((r) => r.piece.kind),
    ['text', 'text', 'text', 'quote', 'code', 'image'],
  )
  assert.equal(rows[4].piece.text, '  x++')
  assert.equal(rows[1].done, true)
  assert.ok(rows.every((r) => r.piece.source === 'field.md'))
  assert.equal(subtree(rows, 1).length, 2)
  assert.equal(make('javascript:alert(1)').url, '')
})

test('Repeated insertion between the same lines never collapses ranks', () => {
  const places = new Map()
  for (let i = 0; i < 1000; i++) {
    const rows = [...places.values()].sort((a, b) => a.rank - b.rank)
    for (let patch of insert(rows, Math.min(1, rows.length), [{ id: i }])) places.set(patch.id, patch)
  }
  const ranked = [...places.values()].sort((a, b) => a.rank - b.rank)
  assert.equal(new Set(ranked.map((r) => r.rank)).size, 1000)
  assert.deepEqual(
    ranked.map((r) => r.id),
    [0, ...Array.from({ length: 999 }, (_, i) => 999 - i)],
  )
})

test('A placement can be removed without disconnecting a reused piece from its notes', () => {
  const data = samples()
  let db = index(data)
  assert.equal(db.uses.get('demo-4').length, 2)
  db.uses.get('demo-4')[0].deleted = true
  db = index(data)
  assert.equal(db.uses.get('demo-4').length, 1)
  assert.equal(db.notes.get('demo-4').length, 1)
  assert.equal(db.edges.get('demo-0')[0], db.edges.get('demo-3')[0])
})

test('Text contrast meets the repo colour-levels rule in all modes', () => {
  for (let background of ['#faf6ec', '#fbfbfa']) {
    for (let dark of [true, false]) {
      let base = complete({ background, ink: '#22221f', accent: '#c34020', muted: '#71716e' })
      if (dark && background === '#fbfbfa')
        base = complete({ background: '#202124', ink: '#f2f1eb', accent: '#ff987d', muted: '#bdbeba' })
      const low = lowestContrast(levels(inMode(base, dark), dark))
      assert.ok(low.ratio >= 4.5, JSON.stringify(low))
    }
  }
})
