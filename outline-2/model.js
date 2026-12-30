export const uid = () => crypto.randomUUID()
export const dateKey = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  )
export const safe = (url) => {
  try {
    let u = new URL(url)
    return ['https:', 'http:'].includes(u.protocol) ? u.href : ''
  } catch {
    return ''
  }
}
export const host = (url) => (safe(url) ? new URL(url).hostname.replace(/^www\./, '') : url)
export const title = (p) => p?.title || p?.text?.split('\n')[0].slice(0, 90) || host(p?.url) || 'Untitled'
export function kindOf(name, mime = '') {
  let group = mime.split('/')[0]
  if (['image', 'audio', 'video'].includes(group)) return group
  let ext = name.split(/[?#]/)[0].toLowerCase().split('.').pop()
  for (let [kind, list] of Object.entries({
    image: 'jpg jpeg png bmp gif webp avif svg',
    audio: 'mp3 wav ogg flac m4a aac',
    video: 'mp4 webm mov m4v',
    pdf: 'pdf',
  }))
    if (list.split(' ').includes(ext)) return kind
  return safe(name) ? 'link' : 'text'
}
export function make(text = '', extra = {}) {
  let url = /^https?:\/\/\S+$/i.test(text.trim()) ? safe(text.trim()) : ''
  return {
    id: uid(),
    type: 'piece',
    kind: url ? kindOf(url) : 'text',
    text: url ? '' : text,
    url,
    ...extra,
  }
}
export function parse(text, source = '') {
  let rows = [],
    base = 0,
    inCode = false,
    code = []
  for (let line of text.replaceAll('\r', '').split('\n')) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        rows.push({ piece: make(code.join('\n'), { source, kind: 'code' }), depth: base })
        code = []
      }
      inCode = !inCode
      continue
    }
    if (inCode) {
      code.push(line)
      continue
    }
    if (!line.trim()) continue
    let [, space, mark = '', task, body] = line
      .replaceAll('\t', '  ')
      .match(/^( *)(#{1,6} |(?:[-*+] |\d+\. )(?:\[([ xX])\] )?|> )?(.*)$/)
    let heading = mark.startsWith('#')
    let depth = heading ? mark.length - 2 : base + Math.floor(space.length / 2)
    if (heading) base = depth + 1
    let piece = make(body, { source })
    if (mark === '> ') piece.kind = 'quote'
    rows.push({
      piece,
      depth,
      style: heading ? 'heading' : task != null ? 'task' : 'body',
      done: !!task?.trim(),
    })
  }
  if (code.length) rows.push({ piece: make(code.join('\n'), { kind: 'code', source }), depth: base })
  return rows
}
export function index(records) {
  let byId = new Map(),
    uses = new Map(),
    pages = new Map(),
    notes = new Map(),
    edges = new Map(),
    pieces = [],
    outlines = []
  const add = (map, key, row) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(row)
  }
  for (let r of records) if (!r.deleted) byId.set(r.id, r)
  for (let r of byId.values()) {
    if (r.type === 'piece') pieces.push(r)
    if (r.type === 'outline') outlines.push(r)
    if (r.type === 'place' && byId.has(r.piece) && byId.has(r.outline)) {
      add(uses, r.piece, r)
      add(pages, r.outline, r)
    }
    if (r.type === 'note') add(notes, r.piece, r)
    if (r.type === 'edge' && byId.has(r.from) && byId.has(r.to)) {
      add(edges, r.from, r)
      add(edges, r.to, r)
    }
  }
  for (let group of pages.values()) group.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
  for (let group of notes.values()) group.sort((a, b) => b.created - a.created)
  pieces.sort((a, b) => b.created - a.created || a.id.localeCompare(b.id))
  outlines.sort((a, b) => b.created - a.created)
  return { byId, uses, pages, notes, edges, pieces, outlines }
}
export function subtree(rows, i) {
  if (i < 0 || i >= rows.length) return []
  let end = i + 1
  while (end < rows.length && rows[end].depth > rows[i].depth) end++
  return rows.slice(i, end)
}
// Leave wide gaps for repeated insertion. Re-space only if we run out of precision.
export function insert(rows, at, incoming) {
  let lo = rows[at - 1]?.rank ?? (rows[at]?.rank ?? Date.now()) - 1024 * (incoming.length + 1)
  let step = ((rows[at]?.rank ?? lo + 1024 * (incoming.length + 1)) - lo) / (incoming.length + 1)
  if (step < 0.01)
    return [...rows.slice(0, at), ...incoming, ...rows.slice(at)].map((p, i) => ({
      ...p,
      rank: 1000 * (i + 1),
    }))
  return incoming.map((p, i) => ({ ...p, rank: lo + step * (i + 1) }))
}
export function samples() {
  const created = Date.UTC(2025, 4, 10),
    rows = []
  const data = [
    ['image', 'Light and concrete', 0],
    [
      'quote',
      'The Eyes of the Skin',
      'Architecture is the art of reconciliation between ourselves and the world, and this mediation takes place through the senses.',
      'Juhani Pallasmaa',
    ],
    ['image', 'Wave study', 1],
    ['image', 'Japanese graphic design', 2],
    ['image', 'Forest bathing', 3],
    [
      'link',
      'Evergreen notes',
      'Notes should be written and organized to evolve over time.',
      'https://notes.andymatuschak.org/Evergreen_notes',
    ],
    ['image', 'A space to think', 4],
    [
      'text',
      'On negative space',
      'The empty part of a composition is doing work, too. Try drawing only the gaps between things.',
    ],
    ['image', 'Paper folds', 5],
    ['image', 'Along the foothills', 6],
    ['image', 'Botanical cyanotype', 7],
    [
      'quote',
      'Walden',
      'I went to the woods because I wished to live deliberately.',
      'Henry David Thoreau',
    ],
    ['image', 'Earth tones', 8],
    [
      'link',
      'Objects to think with',
      'What happens when the thing we study becomes something we can build?',
      'https://www.media.mit.edu/people/papert/overview/',
    ],
    ['text', '', 'What makes a room hold our attention?'],
    [
      'text',
      '',
      'I keep coming back to the stair. Before I see where it leads, the light on the wall tells me which way to move.',
    ],
    ['text', '', 'A rhythm of openings'],
    [
      'text',
      '',
      'In the forest the rhythm is less regular. The spaces between the trunks change as I walk. How could a page do this?',
    ],
    ['code', 'Spacing experiment', 'const interval = (i) => 8 + 4 * Math.sin(i / 3)'],
    ['text', 'Field recording', 'Record the sound of the rain under the eaves.'],
  ]
  data.forEach(([kind, name, body, src], i) =>
    rows.push({
      id: 'demo-' + i,
      type: 'piece',
      kind,
      title: name,
      text: typeof body === 'string' ? body : '',
      source: src || (kind === 'image' ? 'Visual studies' : 'Notebook'),
      url: kind === 'link' ? src : '',
      created: created - i * 1800000,
      updated: created - i * 1800000,
      pinned: [0, 5, 4].includes(i),
    }),
  )
  ;[
    ['Light & space', [14, 15, 0, 1, 16, 17, 4]],
    ['Visual research', [2, 3, 4, 6, 8, 10, 12]],
    ['Learning in public', [5, 13, 18]],
    ['Reading notes', [1, 5, 11]],
    ['Field journal', [9, 17, 19]],
  ].forEach(([name, items], i) => {
    let outline = 'demo-book' + i
    rows.push({ id: outline, type: 'outline', title: name, created: created - i, updated: created - i })
    items.forEach((n, j) =>
      rows.push({
        id: outline + '-' + j,
        type: 'place',
        piece: 'demo-' + n,
        outline,
        rank: 1024 * j,
        depth: 0,
        style: [14, 16].includes(n) ? 'heading' : n === 19 ? 'task' : 'body',
        created,
        updated: created,
      }),
    )
  })
  ;[
    [0, 'Look at the shape of the shadow before the staircase.'],
    [0, 'Compare this diagonal with the poster.'],
    [2, 'The foam draws the edge.'],
    [4, 'Green shifts toward blue in the distance.'],
    [5, 'Rewrite titles as statements that can stand on their own.'],
    [8, 'Make a paper model first.'],
  ].forEach(([i, text], j) =>
    rows.push({
      id: 'demo-note' + j,
      type: 'note',
      piece: 'demo-' + i,
      text,
      created: created + j,
      updated: created + j,
    }),
  )
  rows.push({
    id: 'demo-edge',
    type: 'edge',
    from: 'demo-0',
    to: 'demo-3',
    text: 'A diagonal leads the eye',
    created,
    updated: created,
  })
  return rows
}
export const photo = {
  'demo-0': 0,
  'demo-2': 1,
  'demo-3': 2,
  'demo-4': 3,
  'demo-6': 4,
  'demo-8': 5,
  'demo-9': 6,
  'demo-10': 7,
  'demo-12': 8,
}
