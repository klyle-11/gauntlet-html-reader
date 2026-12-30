// The window. In the app it is one of several: the edge, what a name there shows, the sheet that slides out of it, the
// desk, a card. In a browser it is all of them on one page.
import { MAC } from './draw.ts';
import { dress } from './look.ts';
import { mem, owner } from './memory.ts';
import { edge, shell } from './shell.ts';
import { passages } from './passage.ts';
import { tips } from './tip.ts';

const as = shell ? new URLSearchParams(location.search).get('as') ?? 'edge' : 'all', root = document.documentElement;
root.dataset.as = as;
if (MAC) root.classList.add('mac');

if (owner) { await mem.load(); void mem.follow(); }
mem.onSaid((said) => { if (said.own) { if (owner) Object.assign(mem.own, said.own); dress(); } });
dress();
tips();
passages();
root.dataset.side = mem.own.side;

if (as === 'edge') await (await import('./edge.ts')).begin();
else if (as === 'peek') edge()!.here(window, as, (await import('./edge.ts')).peek());
else if (as === 'card') edge()!.here(window, as, new (await import('./card.ts')).Floating());
else if (as === 'snip') edge()!.here(window, as, (await import('./snip.ts')).snip());
else if (as === 'sheet' || as === 'desk') (await import('./sheet.ts')).begin(as);
else (await import('./tab.ts')).begin(new URLSearchParams(location.search).get('to') ?? undefined);

// Something was added whose page could be kept: one window that is in sight asks whether to. Not the names at the edge, nor what only passes.
if (owner || ['all', 'sheet', 'desk', 'card'].includes(as)) (await import('./ask.ts')).begin(as !== 'edge');

if (owner) {
  const { work } = await import('./workshop.ts');
  mem.onSaid((said) => { if (said.make) void work(); });
  void work();
  // An outline begun once and never written in was not kept.
  const old = [...mem.libraries.values()].filter((l) => !l.gone && !l.name && Date.now() - l.made > 3600e3 && !mem.page(`l:${l.id}`).length);
  if (old.length) mem.change(old.map((l) => ['place', l.id, { gone: Date.now() }]), { keep: false });
}
