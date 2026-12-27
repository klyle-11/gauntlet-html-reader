import assert from 'node:assert/strict'
import test from 'node:test'
import {fromTab} from './capture.js'
import {bridge, syncedClips, sentClips, destinations} from './bridge.js'
import {deliver} from './files.js'

const root = 'Shared/Outline'
const sent = {
  format:'outline-sent/1',app:'ig-rb-ext',name:'ig-rb-ext in Brave',
  items:[
    {id:'abc12345', at:'2025-01-01T00:00:00Z', outline:'outline-a', name:'Study',kind:'link', title:'Folds', text:'Edge count', href:'https://site.test/p',picture:root + '/pictures/ig-rb-ext-abc12345.jpg'},
    {id:'bad',outline:'outline-a',href:'javascript:alert(1)',picture:'../Private/notes.txt'},
    {id:'again',outline:'outline-a',href:'https://site.test/p'},
  ],
}
const library = {
  format:'shared-items/1',app:'ig-rb-ext',writer:'writer',
  items:[
    {id:'two',mediaUrl:'https://site.test/film.mp4',postUrl:'https://site.test/p',isVideo:true},
    {group:'post',items:[
      {id:'three',mediaUrl:'https://site.test/cover'},
      {id:'four',isAudio:true,mediaUrl:'https://site.test/audio'},
      {id:'five',pageVideo:true,mediaUrl:'https://site.test/watch'},
      {id:'bad',mediaUrl:'file:///etc/hosts'},
    ]},
  ],
}
function fixture() {
  const files = new Map()
  let reads = 0, writes = 0
  return {
    files,
    counts:() => ({reads,writes}),
    write(dir, name, bytes) {
      writes++
      files.set(dir + '/' + name,bytes)
    },
    list(dir) {
      return [...files.entries()].flatMap(([key, bytes]) => {
        if (key.slice(0,key.lastIndexOf('/')) !== dir) return []
        return [{name:key.slice(dir.length+1),size:bytes.byteLength,lastModified:1}]
      })
    },
    read(dir,name) {
      reads++
      return files.get(dir + '/' + name)
    },
  }
}

test('sent-ig-rb-ext carries source, picture, outline and intentional repeats', () => {
  const clips = sentClips(sent)
  assert.equal(clips.length,2)
  assert.deepEqual(clips[0],{
    id:'sent-abc12345',title:'Folds',text:'Edge count',kind:'image',
    source:'https://site.test/p',url:'https://site.test/p',asset:'ig-rb-ext-abc12345.jpg',mime:'image/jpeg',
    outline:'outline-a',outlineTitle:'Study',created:Date.UTC(2025,0,1),
  })
  assert.notEqual(clips[0].id,clips[1].id)
  assert.deepEqual(sentClips({format:'outline-sent/2',items:sent.items}),[])
})

test('shared-items groups keep playable sources', () => {
  const clips = syncedClips(library)
  assert.deepEqual(clips.map(c => c.kind),['video','image','audio','link'])
  assert.equal(clips[0].url,'https://site.test/film.mp4')
  assert.equal(clips[0].source,'https://site.test/p')
})

test('ig-rb-ext outlineChoices limits and section addresses', async () => {
  const dir = fixture()
  const id = '263d4eae-c5e1-484e-ab2e-80cd7a7b9026'
  const heads = [{id:'*',text:'invalid'}, {id:'a'.repeat(41),text:'too long'},
    {id:'a'.repeat(40),text:'Heading',depth:9},
    ...Array.from({length:200}, (_,i) => ({id:String(i),text:'Body',depth:1}))]
  await bridge(dir,[{id:'short'}, {id, title:'Practice', at:123, heads}, {id:id+'x'}])
  const file = dir.files.get(root + '/outlines-outline2.json')
  const {menu} = JSON.parse(new TextDecoder().decode(file))
  assert.equal(menu.length,1)
  assert.equal(menu[0].at,123)
  assert.equal(menu[0].heads.length,200)
  assert.deepEqual(menu[0].heads[0],{id:'a'.repeat(40),text:'Heading',depth:6})
  assert.deepEqual(destinations(menu,100),[])
  const clips = sentClips({...sent,items:[
    {id:'x',outline:id,under:'a'.repeat(40),href:'https://site.test/film.mp4?time=1'},
    {id:'y',outline:id,under:'../wrong',href:'https://site.test/photo.png'},
    {id:'z',outline:'short',href:'https://site.test/wrong'},
  ]})
  assert.deepEqual(clips.map(c => [c.kind,c.under]),[['video','a'.repeat(40)],['image',undefined]])
})

test('menu, opt-in library, late pictures and cached reads', async () => {
  const dir = fixture()
  const bytes = data => new TextEncoder().encode(JSON.stringify(data))
  dir.files.set(root + '/sent-ig-rb-ext-brave-123abc.json', bytes(sent))
  dir.files.set('Shared/ig-rb-ext-brave-123abc.json',bytes(library))
  const menu = [{id:'outline-a',title:'Study'}]
  const batch = await bridge(dir,menu,false)
  assert.equal(batch.length,2)
  const json = JSON.parse(new TextDecoder().decode(dir.files.get(root + '/outlines-outline2.json')))
  assert.equal(json.format,'outlines/1')
  assert.equal(json.menu[0].title,'Study')
  const pic = new Uint8Array([255,216,255,217])
  dir.files.set(root + '/pictures/ig-rb-ext-abc12345.jpg',pic)
  const all = await bridge(dir,menu,true)
  assert.equal(all.length,6)
  assert.equal(all[0],batch[0])
  assert.deepEqual(dir.files.get('Outline2/assets/ig-rb-ext-abc12345.jpg'),pic)
  const prev = dir.counts()
  await bridge(dir,menu,true)
  assert.deepEqual(dir.counts(),prev)
})

test('active tab media and text retain the actual source', () => {
  const tab={url:'https://site.test/chapter',title:'Chapter 9'}
  const quote=fromTab(tab,{selectionText:'  Notes  ',linkUrl:'https://else.test/p'})
  assert.equal(quote.text,'Notes')
  assert.equal(quote.source,tab.url)
  assert.equal(quote.url,tab.url + '#:~:text=Notes')
  assert.equal(fromTab(tab,{selectionText:'a-b & c'}).url,tab.url + '#:~:text=a%2Db%20%26%20c')
  const spa={...tab,url:tab.url + '#/chapter'}
  assert.equal(fromTab(spa,{selectionText:'fragment'}).url,spa.url)
  const movie=fromTab(tab,{mediaType:'video',srcUrl:'https://site.test/movie.mp4'})
  assert.equal(movie.kind,'video')
  assert.equal(movie.source,tab.url)
  assert.notEqual(movie.url,tab.url)
  assert.equal(fromTab(tab,{mediaType:'image',srcUrl:'blob:12345'}).kind,'link')
  assert.throws(()=>fromTab({url:'chrome://settings/'}))
})

test('screenshots publish assets before JSON and check folder access first', async () => {
  const writes = []
  function folder(path='') {
    return {
      queryPermission:async () => 'granted',
      getDirectoryHandle:name => folder(path + name + '/'),
      getFileHandle:name => ({createWritable:() => ({
        write(data) { writes.push([path+name,data]) },
        close() {},
      })}),
    }
  }
  const clip = {kind:'image',id:'abc',blob:new Blob(['png']),note:'shape',outline:'folder'}
  await deliver(folder(),clip)
  assert.deepEqual(writes.map(([name])=>name),['Outline2/assets/abc.png','In/abc.json'])
  assert.deepEqual(JSON.parse(writes[1][1]),{kind:'image',asset:'abc.png',mime:'image/png',note:'shape',outline:'folder'})
  await assert.rejects(deliver({queryPermission:async () => 'prompt'},clip))
})

import {annotationClip} from './annotation.js'

test('Web Annotation preserves comments and the path back to the selected words', () => {
  const clip = annotationClip({
    type:'Annotation', target:{source:'https://book.example/1',selector:[
      {type:'TextPositionSelector',start:1,end:3},
      {type:'TextQuoteSelector',exact:'open sky'},
    ]},
    body:[{type:'TextualBody',value:'A recurring image'},{type:'Image',value:'ignored'}],
  })
  assert.equal(clip.text,'open sky')
  assert.equal(clip.url,'https://book.example/1#:~:text=open%20sky')
  assert.equal(clip.note,'A recurring image')
  assert.equal(annotationClip({url:'file:///folder',quote:'private'}),null)
})
