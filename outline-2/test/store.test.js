import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Journal } from '../store.js'

const piece = {id:'piece',type:'piece',kind:'quote',title:'Then',text:'Will it merge?'}
const first = {id:'seed',clock:1,time:1,changes:[{...piece,created:1,updated:1}]}

test('unrelated edits merge despite duplicate files and out-of-order arrivals', () => {
  const a = new Journal(), b = new Journal()
  a.apply(first)
  b.apply(first)
  const left = a.prepare([{...a.get('piece'), title:'Now'}])
  const right = b.prepare([{...b.get('piece'), text:'Yes.'}])
  assert.deepEqual(Object.keys(left.changes[0]), ['id','type','title','updated'])
  a.apply(left)
  a.apply(right)
  b.apply(right)
  b.apply(left)
  assert.equal(b.get('piece').title,'Now')
  assert.equal(a.get('piece').text,'Yes.')
  assert.deepEqual(a.all(), b.all())
  const late = new Journal()
  for (const e of [left, right, left, first, right]) late.apply(e)
  assert.deepEqual(a.history('piece'),late.history('piece'))
  assert.equal(late.history('piece').length, 2)
  assert.deepEqual(a.all(), late.all())
})

test('same-field edits survive as revisions, including a tombstone', () => {
  const a = new Journal(), b = new Journal()
  const version = (id, fields) => ({id,clock:2,time:100,changes:[{id:'piece', type:'piece', ...fields}]})
  const edits = [first, version('a',{text:'One'}), version('b',{text:'Two'}), version('c',{deleted:true})]
  edits.forEach(e => a.apply(e))
  edits.reverse().forEach(e => b.apply(e))
  assert.equal(a.get('piece').deleted,true)
  assert.equal(a.get('piece').text,'Two')
  assert.deepEqual(a.history('piece').map(row => row.text), ['Two','One','Will it merge?'])
  assert.deepEqual(a.all(),b.all())
  assert.deepEqual(a.history('piece'),b.history('piece'))
  a.apply(a.prepare([{id:'piece',deleted:false}]))
  assert.equal(a.get('piece').deleted,false)
})

test('one action may make several records. Unknown fields, paths and active URLs are dropped', () => {
  const db = new Journal()
  db.apply(db.prepare([{...piece, url:'javascript:alert(1)',asset:'../foo',foreign:'unknown'},
    {id:'outline',type:'outline',title:'My project'},
    {id:'placement',type:'place',outline:'outline',piece:'piece',depth:1,rank:0.5}]))
  assert.equal(db.all().length,3)
  assert.equal(db.get('piece').url,undefined)
  assert.equal(db.get('piece').asset,undefined)
  assert.equal(db.get('piece').foreign,undefined)
  assert.equal(db.get('placement').rank,0.5)
  assert.equal(db.prepare([{...db.get('piece')}]),undefined)
  assert.throws(() => db.prepare([{id:'foo',type:'rogue'}]))
})
