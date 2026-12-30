// A Word document, made here: real headings, lists, quotations, links, pictures, and the sources as a numbered list the
// numbers in the text lead to. Pages, Google Docs and LibreOffice open it as well.
import { crc32, deflateRawSync } from 'node:zlib';
import { captionOf, faced, row, shapeOf, sourceParts, unfolded, type Leaving, type Picture, type Ref, type Said } from './out.ts';

export interface File { name: string; data: Buffer | string }
/** The files, in one: what a .docx is, and what several pictures travel in. */
export function zip(files: File[]): Buffer {
  const parts: Buffer[] = [], list: Buffer[] = [], now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), data = typeof f.data === 'string' ? Buffer.from(f.data) : f.data, small = /\.(jpe?g|png|gif|webp|mp4|zip)$/i.test(f.name) ? null : deflateRawSync(data), body = small && small.length < data.length ? small : data, head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(body === small ? 8 : 0, 8); head.writeUInt16LE(time, 10); head.writeUInt16LE(day, 12);
    head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20, 4); head.copy(entry, 6, 4, 30); entry.writeUInt32LE(at, 42);
    parts.push(head, name, body); list.push(entry, name);
    at += head.length + name.length + body.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

const xml = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
/** How large the six headings are, in half points. */
const BIG = [32, 27, 24, 23, 22, 22];
const WIDE = 600;       // the width of the text, in pixels of a screen
/** The number of a source as it stands behind something, and the room it and a space take behind a picture. */
const label = (r: Ref): string => `${r.source.n}${r.at ? `, ${r.at}` : ''}`;
const after = (all: (Ref | false | undefined)[]): number => 5 + 5.5 * Math.max(0, ...all.map((r) => (r ? label(r).length : 0)));

export function toDocx(l: Leaving, { letter = false }: { letter?: boolean } = {}): Buffer {
  const links: string[] = [], media: { name: string; pic: Picture }[] = [], many = l.sources.length > 1;
  const link = (url: string, inner: string): string => { if (!/^(https?|mailto):/i.test(url)) return inner; let i = links.indexOf(url); if (i < 0) i = links.push(url) - 1; return `<w:hyperlink r:id="l${i}">${inner}</w:hyperlink>`; };
  const run = (text: string, look = ''): string => text.split('\n').map((t, i) => `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`).join('');
  const sup = (r?: Ref): string => (r && many ? `<w:hyperlink w:anchor="source${r.source.n}">${run(label(r), '<w:vertAlign w:val="superscript"/>')}</w:hyperlink>` : '');
  const say = (all: Said[], base = 23): string => all.map((r) => {
    const to = r.href || (r.ref?.url && !many ? r.ref.url : ''), look = `${r.c || to ? `<w:rStyle w:val="${r.c ? 'Typed' : 'Hyperlink'}"/>` : ''}${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}${r.s ? '<w:strike/>' : ''}${r.z ? `<w:sz w:val="${Math.round(base * r.z)}"/><w:szCs w:val="${Math.round(base * r.z)}"/>` : ''}${r.m ? '<w:highlight w:val="yellow"/>' : ''}`, t = run(r.text, look);
    return (to ? link(to, t) : t) + sup(r.ref);
  }).join('');
  const cite = (r: Ref): string => { const p = sourceParts(r.source, r.at), to = r.url || p.url, name = p.title || p.by, it = p.title ? '<w:i/>' : '', parts = [p.title && p.by && run(p.by), name && (to ? link(to, run(name, `<w:rStyle w:val="Hyperlink"/>${it}`)) : run(name, it)), p.more && run(p.more)].filter(Boolean); return parts.join(run(', ')) + sup(r); };
  const para = (inner: string, look = '', more = ''): string => `<w:p>${look || more ? `<w:pPr>${look ? `<w:pStyle w:val="${look}"/>` : ''}${more}</w:pPr>` : ''}${inner}</w:p>`;
  let shown = 0;
  const image = (pic: Picture, w: number, h: number, alt: string): string => {
    let i = media.findIndex((m) => m.pic === pic);
    if (i < 0) i = media.push({ name: `picture${media.length + 1}.${pic.mime.split('/')[1].replace('jpeg', 'jpg')}`, pic }) - 1;
    const size = `cx="${Math.round(w * 9525)}" cy="${Math.round(h * 9525)}"`, n = ++shown;
    return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/><wp:docPr id="${n}" name="Picture ${n}" descr="${xml(alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="m${i}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const out: string[] = l.title ? [para(run(l.title), 'Title')] : [];
  let lists = 0;                      // numbered lists so far: each begins at 1
  for (const b of unfolded(l.blocks)) {
    if (b.is === 'head') out.push(para(say(b.says, BIG[b.level - 1]), `Heading${b.level}`));
    else if (b.is === 'point' && b.n) { if (!b.depth && b.n === 1 || !lists) lists++; out.push(para(say(b.says), 'ListParagraph', `<w:numPr><w:ilvl w:val="${Math.min(8, b.depth)}"/><w:numId w:val="${lists + 2}"/></w:numPr>`)); }
    else if (b.is === 'table') { const w = Math.floor(9000 / b.rows[0].length), edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((e) => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join(''); out.push(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${edge}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${b.rows[0].map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${b.rows.map((r, i) => `<w:tr>${i ? '' : '<w:trPr><w:tblHeader/></w:trPr>'}${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${para(say(i ? c : c.map((x) => ({ ...x, b: true }))), '', '<w:spacing w:before="40" w:after="40"/>')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`, para(b.ref ? cite(b.ref) : '', b.ref ? 'From' : '')); }
    else if (b.is === 'words') out.push(para(`${b.moment ? (b.moment.url ? link(b.moment.url, run(b.moment.text, '<w:rStyle w:val="Hyperlink"/>')) : run(b.moment.text)) + run('  ') : ''}${say(b.says)}`, '', b.depth ? `<w:ind w:left="${b.depth * 420}"/>` : ''));
    else if (b.is === 'point') out.push(b.box === undefined ? para(say(b.says), 'ListParagraph', `<w:numPr><w:ilvl w:val="${Math.min(8, b.depth)}"/><w:numId w:val="1"/></w:numPr>`) : para(run(b.box ? '☑\u2002' : '☐\u2002') + say(b.says), 'ListParagraph', `<w:ind w:left="${360 + b.depth * 420}" w:hanging="360"/>`));
    else if (b.is === 'code') { out.push(para(run(b.text), 'Code')); if (b.ref) out.push(para(cite(b.ref), 'From')); }
    else if (b.is === 'quote') { if (b.words.length) out.push(para(say(b.words), 'Quote', b.ref ? '<w:keepNext/>' : '')); if (b.ref) out.push(para(cite(b.ref), 'From', '<w:ind w:left="420"/>')); if (b.says.length) out.push(para(say(b.says))); }
    else if (b.is === 'pictures') {
      const sizes = row(b.all.map((p) => shapeOf(p.thing, p.pic)), WIDE - 2, b.all.map((p) => p.wide), after(b.all.map((p) => many && p.ref))), only = b.all.length === 1 ? b.all[0] : undefined, seen = (p: Picture | null): p is Picture => !!p && /^image\/(jpeg|png|gif)$/.test(p.mime);
      out.push(para(b.all.map((p, i) => (seen(p.pic) ? image(p.pic, sizes[i].w, sizes[i].h, captionOf(p.thing)) : run(captionOf(p.thing) || 'a picture', '<w:i/>')) + (only ? '' : sup(p.ref))).join(run(' ')), '', `${only?.ref || b.says.length ? '<w:keepNext/>' : ''}<w:spacing w:line="240" w:lineRule="auto"/>`));
      if (only?.ref) out.push(para(cite(only.ref), 'From'));
      if (b.says.length) out.push(para(say(b.says)));
    } else if (b.is === 'card') {
      // Its picture over its name, as large as it stands in the page.
      if (b.pic && /^image\/(jpeg|png|gif)$/.test(b.pic.mime)) { const f = faced(b.thing, b.pic, WIDE - 2); out.push(para(image(b.pic, f.w, f.h, b.title), '', '<w:keepNext/><w:spacing w:line="240" w:lineRule="auto"/>')); }
      out.push(para((b.url ? link(b.url, run(b.title, '<w:rStyle w:val="Hyperlink"/>')) : run(b.title)) + (b.url ? '' : sup(b.ref)) + (b.about ? run(`\n${b.about}`, '<w:color w:val="666666"/>') : ''))); if (b.says.length) out.push(para(say(b.says)));
    } else if (b.is === 'rule') out.push(para('', '', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>'));
    else out.push(para(say(b.says), 'Beside'));
  }
  if (many) {
    out.push(para(run('Sources'), 'Heading1'));
    for (const s of l.sources) { const p = sourceParts(s), parts = [p.by && run(p.by), p.title && run(p.title, '<w:i/>'), p.more && run(p.more), p.url && link(p.url, run(p.url, '<w:rStyle w:val="Hyperlink"/>'))].filter(Boolean); out.push(para(`<w:bookmarkStart w:id="${s.n}" w:name="source${s.n}"/>${parts.join(run(', '))}${p.seen ? run(` (${p.seen})`) : ''}<w:bookmarkEnd w:id="${s.n}"/>`, 'ListParagraph', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>')); }
  }
  const page = letter ? '<w:pgSz w:w="12240" w:h="15840"/>' : '<w:pgSz w:w="11906" w:h="16838"/>', margin = letter ? 1620 : 1453, rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const style = (id: string, name: string, based: string, p: string, r: string, next = ''): string => `<w:style w:type="paragraph" w:styleId="${id}"${/^(Code|From|Beside)$/.test(id) ? ' w:customStyle="1"' : ''}><w:name w:val="${name}"/>${based ? `<w:basedOn w:val="${based}"/>` : ''}${next ? `<w:next w:val="${next}"/>` : ''}<w:qFormat/>${p ? `<w:pPr>${p}</w:pPr>` : ''}${r ? `<w:rPr>${r}</w:rPr>` : ''}</w:style>`;
  const head = (n: number, size: number, before: number): string => style(`Heading${n}`, `heading ${n}`, 'Normal', `<w:keepNext/><w:spacing w:before="${before}" w:after="80" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:sz w:val="${size}"/>`, 'Normal');
  const styles = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="150" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>${style('Title', 'Title', 'Normal', '<w:spacing w:after="240" w:line="240" w:lineRule="auto"/>', '<w:b/><w:sz w:val="46"/>', 'Normal')}${BIG.map((size, i) => head(i + 1, size, [360, 280, 220, 180, 160, 160][i])).join('')}${style('ListParagraph', 'List Paragraph', 'Normal', '<w:spacing w:after="60"/>', '')}${style('Quote', 'Quote', 'Normal', '<w:spacing w:before="120" w:after="60"/><w:ind w:left="420" w:right="420"/>', '')}${style('From', 'From', 'Normal', '<w:spacing w:after="200"/>', '<w:color w:val="595959"/><w:sz w:val="19"/>')}${style('Code', 'Code', 'Normal', '<w:pBdr><w:left w:val="single" w:sz="4" w:space="6" w:color="F3F1EE"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F3F1EE"/><w:spacing w:line="264" w:lineRule="auto"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="19"/>')}${style('Beside', 'Beside', 'Normal', '<w:ind w:left="840"/>', '<w:i/><w:color w:val="595959"/>')}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1F5FA8"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="character" w:customStyle="1" w:styleId="Typed"><w:name w:val="Typed"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="20"/></w:rPr></w:style></w:styles>`;
  const levels = Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${['•', '◦', '▪'][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 + i * 420}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
  const numbering = `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="420" w:hanging="420"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%${i + 1}."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 + i * 420}" w:hanging="360"/></w:pPr></w:lvl>`).join('')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>${Array.from({ length: lists }, (_, i) => `<w:num w:numId="${i + 3}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  const types = [...new Set(media.map((m) => m.name.split('.')[1]))].map((e) => `<Default Extension="${e}" ContentType="image/${e === 'jpg' ? 'jpeg' : e}"/>`).join(''), part = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  return zip([
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types}<Override PartName="/word/document.xml" ContentType="${part}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${part}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${part}numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="d" Type="${rel}/officeDocument" Target="word/document.xml"/><Relationship Id="p" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(l.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>` },
    { name: 'word/document.xml', data: `${HEAD}<w:document ${W}><w:body>${out.join('')}<w:sectPr>${page}<w:pgMar w:top="1440" w:right="${margin}" w:bottom="1440" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>` },
    { name: 'word/styles.xml', data: styles }, { name: 'word/numbering.xml', data: numbering },
    { name: 'word/_rels/document.xml.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s" Type="${rel}/styles" Target="styles.xml"/><Relationship Id="n" Type="${rel}/numbering" Target="numbering.xml"/>${links.map((u, i) => `<Relationship Id="l${i}" Type="${rel}/hyperlink" Target="${xml(u)}" TargetMode="External"/>`).join('')}${media.map((m, i) => `<Relationship Id="m${i}" Type="${rel}/image" Target="media/${m.name}"/>`).join('')}</Relationships>` },
    ...media.map((m) => ({ name: `word/media/${m.name}`, data: Buffer.from(m.pic.data.buffer, m.pic.data.byteOffset, m.pic.data.byteLength) })),
  ]);
}

/** The same as rich text: what Word, Pages and Mail take from the clipboard with the pictures in it. */
export function toRtf(l: Leaving): string {
  const many = l.sources.length > 1;
  const esc = (s: string): string => { let out = ''; for (const c of s) { const n = c.codePointAt(0)!; if (c === '\n') out += '\\line '; else if (c === '\t') out += '\\tab '; else if (/[\\{}]/.test(c)) out += `\\${c}`; else if (n < 32) continue; else if (n < 128) out += c; else for (const u of [c.charCodeAt(0), ...(c.length > 1 ? [c.charCodeAt(1)] : [])]) out += `\\u${u > 32767 ? u - 65536 : u}?`; } return out; };
  const link = (url: string, inner: string): string => (/^(https?|mailto):/i.test(url) ? `{\\field{\\*\\fldinst HYPERLINK "${url.replace(/[\\{}"]/g, encodeURIComponent)}"}{\\fldrslt {\\cf1\\ul ${inner}}}}` : inner);
  const sup = (r?: Ref): string => (r && many ? `{\\super ${esc(label(r))}}` : '');
  const say = (all: Said[], base = 23): string => all.map((r) => { const look = `${r.c ? '\\f1' : ''}${r.c || r.z ? `\\fs${Math.round((r.c ? 20 : base) * (r.z ?? 1))}` : ''}${r.b ? '\\b' : ''}${r.i ? '\\i' : ''}${r.s ? '\\strike' : ''}${r.m ? '\\highlight2' : ''}`, t = look ? `{${look} ${esc(r.text)}}` : esc(r.text), to = r.href || (!many && r.ref?.url) || ''; return (to ? link(to, t) : t) + sup(r.ref); }).join('');
  const cite = (r: Ref): string => { const p = sourceParts(r.source, r.at), to = r.url || p.url, name = p.title ? `{\\i ${esc(p.title)}}` : esc(p.by); return [p.title ? esc(p.by) : '', name && to ? link(to, name) : name, esc(p.more)].filter(Boolean).join(', ') + sup(r); };
  const para = (inner: string, look = ''): string => `\\pard\\plain\\f0\\fs23\\sa150\\sl276\\slmult1${look} ${inner}\\par\n`;
  const out: string[] = l.title ? [para(esc(l.title), '\\s7\\b\\fs44\\sa220')] : [];
  let lists = 0;
  for (const b of unfolded(l.blocks)) {
    if (b.is === 'head') out.push(para(say(b.says, BIG[b.level - 1]), `\\s${b.level}\\outlinelevel${b.level - 1}\\keepn\\sb260\\sa80\\b\\fs${BIG[b.level - 1]}`));
    else if (b.is === 'words') out.push(para(`${b.moment ? `${b.moment.url ? link(b.moment.url, b.moment.text) : b.moment.text}  ` : ''}${say(b.says)}`, b.depth ? `\\li${b.depth * 420}` : ''));
    else if (b.is === 'point' && b.n) { if (!b.depth && b.n === 1 || !lists) lists++; out.push(para(`{\\listtext ${b.n}.\\tab }${say(b.says)}`, `\\ls${lists + 1}\\ilvl${Math.min(8, b.depth)}\\fi-360\\li${360 + b.depth * 420}\\sa60`)); }
    else if (b.is === 'table') { const w = Math.floor(9000 / b.rows[0].length), row = `\\trowd\\trgaph80${b.rows[0].map((_, i) => `${['t', 'l', 'b', 'r'].map((e) => `\\clbrdr${e}\\brdrs\\brdrw5`).join('')}\\cellx${(i + 1) * w}`).join('')}`; for (const [i, r] of b.rows.entries()) out.push(`${row}\n${r.map((c) => `\\pard\\plain\\intbl\\f0\\fs22 ${say(i ? c : c.map((x) => ({ ...x, b: true })))}\\cell`).join('\n')}\n\\row\n`); if (b.ref) out.push(para(cite(b.ref), '\\fs19\\cf4')); }
    else if (b.is === 'point') out.push(b.box === undefined ? para(`{\\listtext\\bullet\\tab }${say(b.says)}`, `\\ls1\\ilvl${Math.min(8, b.depth)}\\fi-360\\li${360 + b.depth * 420}\\sa60`) : para(`${esc(b.box ? '☑' : '☐')}\\tab ${say(b.says)}`, `\\fi-360\\li${360 + b.depth * 420}\\sa60`));
    else if (b.is === 'code') { out.push(para(esc(b.text), '\\s9\\f1\\fs19\\cbpat3')); if (b.ref) out.push(para(cite(b.ref), '\\fs19\\cf4')); }
    else if (b.is === 'quote') { if (b.words.length) out.push(para(say(b.words), '\\s8\\li420\\ri420\\sa60')); if (b.ref) out.push(para(cite(b.ref), '\\li420\\fs19\\cf4\\sa200')); if (b.says.length) out.push(para(say(b.says))); }
    else if (b.is === 'pictures') {
      const sizes = row(b.all.map((p) => shapeOf(p.thing, p.pic)), WIDE - 2, b.all.map((p) => p.wide), after(b.all.map((p) => many && p.ref))), only = b.all.length === 1 ? b.all[0] : undefined;
      out.push(para(b.all.map((p, i) => (p.pic && /jpeg|png/.test(p.pic.mime) ? `{\\pict\\${p.pic.mime === 'image/png' ? 'png' : 'jpeg'}blip\\picw${Math.round(p.pic.w)}\\pich${Math.round(p.pic.h)}\\picwgoal${Math.round(sizes[i].w * 15)}\\pichgoal${Math.round(sizes[i].h * 15)}\n${Buffer.from(p.pic.data.buffer, p.pic.data.byteOffset, p.pic.data.byteLength).toString('hex')}}` : `{\\i ${esc(captionOf(p.thing) || 'a picture')}}`) + (only ? '' : sup(p.ref))).join(' '), '\\sl0'));
      if (only?.ref) out.push(para(cite(only.ref), '\\fs19\\cf4'));
      if (b.says.length) out.push(para(say(b.says)));
    } else if (b.is === 'card') { out.push(para((b.url ? link(b.url, esc(b.title)) : esc(b.title)) + (b.url ? '' : sup(b.ref)) + (b.about ? `\\line {\\cf4 ${esc(b.about)}}` : ''))); if (b.says.length) out.push(para(say(b.says))); }
    else if (b.is === 'rule') out.push(para('', '\\brdrb\\brdrs\\brdrw10'));
    else out.push(para(say(b.says), '\\li840\\i\\cf4'));
  }
  if (many) out.push(para('Sources', '\\s1\\outlinelevel0\\keepn\\sb260\\sa80\\b\\fs32'), ...l.sources.map((s) => { const p = sourceParts(s); return para(`${s.n}.\\tab ${[esc(p.by), p.title && `{\\i ${esc(p.title)}}`, esc(p.more), p.url && link(p.url, esc(p.url))].filter(Boolean).join(', ')}${p.seen ? ` (${esc(p.seen)})` : ''}`, '\\fi-420\\li420\\sa60'); }));
  // The lists themselves, so that Word and TextEdit go on with them when one writes further.
  const levels = (f: (i: number) => string): string => Array.from({ length: 9 }, (_, i) => `{\\listlevel${f(i)}\\fi-360\\li${360 + i * 420}}`).join('');
  const lists_ = `{\\*\\listtable{\\list\\listtemplateid1\\listhybrid${levels(() => "\\levelnfc23\\levelnfcn23\\leveljc0\\levelstartat1{\\leveltext\\'01\\u8226?;}{\\levelnumbers;}")}{\\listname ;}\\listid1}{\\list\\listtemplateid2\\listhybrid${levels((i) => `\\levelnfc0\\levelnfcn0\\leveljc0\\levelstartat1{\\leveltext\\'02\\'0${i}.;}{\\levelnumbers\\'01;}`)}{\\listname ;}\\listid2}}{\\*\\listoverridetable{\\listoverride\\listid1\\listoverridecount0\\ls1}${Array.from({ length: lists }, (_, i) => `{\\listoverride\\listid2\\listoverridecount1{\\lfolevel\\listoverridestartat\\levelstartat1}\\ls${i + 2}}`).join('')}}`;
  return `{\\rtf1\\ansi\\ansicpg1252\\uc1\\deff0{\\*\\generator Outline;}{\\fonttbl{\\f0\\fswiss\\fcharset0 Calibri;}{\\f1\\fmodern\\fcharset0 Consolas;}}{\\colortbl;\\red31\\green95\\blue168;\\red255\\green240\\blue153;\\red243\\green241\\blue238;\\red89\\green89\\blue89;}{\\stylesheet{\\s0 Normal;}${BIG.map((_, i) => `{\\s${i + 1}\\outlinelevel${i} heading ${i + 1};}`).join('')}{\\s7 Title;}{\\s8 Quote;}{\\s9 Code;}}${lists_}\n${out.join('')}}`;
}
