// What the hub keeps behind a lock: a folder, a tag, a collection. The hub answers for such a document as if it were not
// there, and so does Outline: it is not listed, found, opened or named here, whether or not the hub has it open just now.
// The rules are the hub's own. Where there is a doubt, something is locked.

/** A path in the hub's folder as its parts say it; '' when it leads out of it, or to something hidden. */
export function pathIn(path: string): string {
  const out: string[] = [], odd = process.platform === 'win32' ? /[\\:*?"<>|\0-\x1f\x7f]|[. ]$/ : /[\\\0-\x1f\x7f]/;
  for (const p of path.split('/')) { if (!p || p === '.') continue; if (p[0] === '.' || odd.test(p) || /^node_modules$/i.test(p)) return ''; out.push(p); }
  return out.join('/');
}

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? v as Bag : {}), list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []), word = (v: unknown): string => (typeof v === 'string' ? v : '');
/** What a tag or a collection holds, as a path: it is written as part of an address, and may end in a place within the document. '' for what is no file. */
function target(t: string): string {
  if (!t || t[0] === '#' || /^[^/]*:/.test(t)) return '';
  return t.split('#')[0].replace(/(?:%[0-9a-f]{2})+/gi, (all) => { try { return decodeURIComponent(all); } catch { return all; } });
}
/** Upper and lower case are one, and so are the two ways to write é: on many disks they are. */
const plain = (s: string): string => s.normalize('NFC').toLowerCase();

export class Locks {
  private folders = new Set<string>();
  private files = new Set<string>();
  private tags = new Set<string>();
  /** `settings`: the hub's; `tags`: the file it keeps its tags in, or undefined when they are among the settings still. */
  constructor(settings: unknown, tags?: unknown) {
    const s = bag(settings);
    for (const folder of Object.keys(bag(s.locks))) this.hold(`${folder}/`);
    for (const tag of Object.keys(bag(s.tagLocks))) this.tags.add(plain(tag));
    for (const id of Object.keys(bag(s.collLocks))) {
      const c = bag(list(s.collections).find((x) => bag(x).id === id));
      for (const t of [...list(c.items).map((x) => word(bag(x).target)), ...list(c.keep).map(word)]) if (t[0] === '#') this.tags.add(plain(t.slice(1))); else this.hold(target(t));
      for (const t of [...list(c.tags), ...list(bag(c.rule).tags)]) if (word(t)) this.tags.add(plain(word(t)));
    }
    this.tags.delete('');
    if (this.tags.size) for (const t of list(tags ?? s.tags ?? s.groups).map(bag)) if (this.tagged(word(t.tag))) for (const x of list(t.items)) this.hold(target(word(bag(x).target)));
  }
  /** All that a path stands for: a folder, when it ends in /, or one file. */
  private hold(path: string): void { const at = plain(path.split('/').filter((p) => p && p !== '.').join('/')); if (at) (path.endsWith('/') ? this.folders : this.files).add(at); }
  /** A tag that is locked, or one under it. */
  private tagged(tag: string): boolean { const t = plain(tag); for (const l of this.tags) if (t === l || t.startsWith(`${l}:`)) return true; return false; }

  get none(): boolean { return !this.folders.size && !this.files.size && !this.tags.size; }
  /** Whether a document can be locked by what it says itself: then it is read before anything is said of it. */
  get byTag(): boolean { return this.tags.size > 0; }
  /** `tags`: those that the document's own front matter gives. */
  shut(path: string, tags: string[] = []): boolean {
    const p = plain(path);
    if (this.files.has(p) || this.folders.has(p)) return true;
    for (let i = p.indexOf('/'); i >= 0; i = p.indexOf('/', i + 1)) { const up = p.slice(0, i); if (this.folders.has(up) || this.files.has(up)) return true; }
    return tags.some((t) => this.tagged(t));
  }
}
