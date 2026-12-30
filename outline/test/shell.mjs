// The app itself, at the side of a screen, over another app: what a hand does there, and what other apps ask of it.
//   npm run test:shell
// The screen is one that nobody sees (screen.mjs), so it runs on a Linux computer, also on one without a screen.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { HOST } from '../core/extension.ts';
import { framed, messages } from '../core/relay.ts';
import { Wire } from '../core/wire.ts';
import { recorded } from './browser.mjs';
import { missing, rest, screen } from './screen.mjs';

const none = missing('Xvfb', 'openbox', 'xdotool');
if (none.length) { console.error(`This needs ${none.join(', ')}:\n  sudo apt install xvfb openbox xdotool`); process.exit(1); }

let on, app, player, other, words, gears, cogs, noise;
const got = [], log = () => join(on.dir, 'net.json'), hub = () => join(on.dir, 'hub'), start = () => on.start({ args: [`--log-net-log=${log()}`], more: { OUTLINE_HUB: hub() } });
/** Which window has the keys: one of ours, or the other app. */
const keys = () => (on.keys() === 'Outline' ? 'ours' : 'theirs');
const until = async (is, what, most = 6000) => { for (const t = Date.now(); ;) { const r = await is(); if (r) return r; if (Date.now() - t > most) { let st = ''; try { st = ` [${await seen()}] [${await tabs().catch(() => 'no desk')}] ${JSON.stringify(await app.windows())}`; } catch {} throw new Error(`it did not happen: ${what}${st}`); } await rest(20); } };
const seen = async () => (await app.windows()).map((w) => w.as).sort().join(' ');
const ask = (m) => player.ask('outline', m);
/** The lines of a page as they are kept, and as a window shows them. */
const kept = async (at) => (await ask({ do: 'read', at })).lines.map((l) => `${l.look ? `${l.look} ` : ''}${l.text}`);
const shown = async (as) => (await app.part(as)).evaluate(() => [...document.querySelectorAll('.pane.main .paper [data-line]')].map((x) => x.textContent).filter(Boolean));
const name = async (at) => app.spot('edge', app.edge.locator(`.tab[data-to="${at}"]`));
/** The tabs of the main window by their names, the one in front with a star (the two fixed ones, the Library and the settings, are not among them: `panel` says which of them is open, 'wall' or 'looks', or ''); and all of them closed, which puts the window away. */
const panel = async () => (await app.part('desk')).evaluate(() => { const t = document.querySelector('.fixedtab[aria-expanded="true"]'), s = document.querySelector('.slot'); return t && s && !s.hidden && s.offsetWidth > 100 ? t.dataset.panel : ''; });
const tabs = async () => (await app.part('desk')).evaluate(() => [...document.querySelectorAll('.tabrow .tabstop')].map((t) => `${t.textContent}${t.getAttribute('aria-selected') === 'true' ? '*' : ''}`).join());
const bare = async () => { await app.side((s) => { const d = s.large?.part.desk, t = d?.tabs; if (t?.all.length && d.slot.which) d.slot.shut(); while (t?.all.length) t.close(t.at, !!s.wide); if (d?.slot.which) d.slot.shut(); for (const c of [...s.cards.keys()]) s.settled(c, true); }); };
/** The pointer on nothing of ours, and nothing of ours out; with the main window away, no tab is left of what the page at the edge showed (it shows the same tabs). */
const away0 = async () => { await on.point(300, 860, 4); await app.side((s) => s.tuck()); await until(async () => (await seen()) === 'edge', 'only the edge is there'); };
const away = async () => { await on.point(300, 860, 4); await app.side((s) => { s.tuck(); const t = s.large?.part.desk.tabs; if (!s.wide) while (t?.all.length) t.close(t.at, false); }); await until(async () => (await seen()) === 'edge', 'only the edge is there'); };

before(async () => {
  on = await screen();
  player = new Wire({ app: 'player', name: 'PiP Player', takes: ['put'] }, (m) => { got.push(m); return {}; }, join(on.dir, 'wire'));
  await player.start();
  mkdirSync(join(hub(), 'Sea'), { recursive: true });
  const far = 'And so on, for as long as it takes to be further down than one can see.\n\n'.repeat(40);
  for (const [name, says] of [['hub.json', '{}'], ['Sea/tides.md', `# Tides\n\nHow [boats](boats.md#at-anchor) lie in it.\n\n${far}## Spring tide\n\nWhen the moon is full.\n\n${far}`], ['Sea/boats.md', `# Boats\n\n${far}## At anchor\n\nThey turn with the water.\n\n${far}`]]) writeFileSync(join(hub(), name), says);
  app = await start();
  await until(() => player.here().includes('outline'), 'Outline is on the wire');
  ({ page: gears } = await ask({ do: 'put', to: 'Gears', md: '# To think with\n\n- one\n- two\n\n# In the mill\n\n- big wheel: 48 teeth\n- small wheel: 12 teeth' }));
  await until(async () => (await app.edge.locator(`.tab[data-to="${gears}"]`).count()) === 1, 'its name is at the edge');
  // Another app, with words in it.
  other = await createRequire(import.meta.url)('playwright').chromium.launch({ headless: false, env: on.env, args: ['--window-position=100,60', '--window-size=900,600', '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  words = await (await other.newContext({ viewport: null })).newPage();
  await words.setContent('<p id=a style="font-size:24px;margin:80px">You feel the push.</p>');
  await rest(1500);
}, { timeout: 40_000 });
after(async () => { player?.close(); await other?.close(); await on?.stop(); });

test('rested on, a name shows its page; left, it is gone', async () => {
  await on.point(...await name(gears), 6);
  await until(async () => (await seen()) === 'edge peek', 'the page is beside it');
  assert.match(await (await app.part('peek')).locator('.peek').innerText(), /big wheel: 48 teeth/);
  await on.point(300, 860, 6);
  await until(async () => (await seen()) === 'edge', 'it has gone');
});

test('pressed, its page comes out, and what is typed is kept', async () => {
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()).includes('sheet'), 'the sheet');
  const sheet = await app.part('sheet');
  await until(async () => (await shown('sheet')).includes('two'), 'its lines');
  await until(() => keys() === 'ours', 'the keys go to it');
  await on.point(...await app.spot('sheet', sheet.getByText('two', { exact: true })), 4); on.hand('click', 1); on.hand('key', 'End'); on.hand('type', '--delay', 20, ' and more'); on.hand('key', 'Return'); on.hand('type', '--delay', 20, 'three');
  await until(async () => (await kept(gears)).includes('li three'), 'the new line');
  assert.deepEqual((await kept(gears)).slice(0, 4), ['h1 To think with', 'li one', 'li two and more', 'li three']);
});

test('one goes back to the other app: the page has gone, and what is sent “here” lands where the pencil was', async () => {
  await on.point(400, 500, 6); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge', 'the sheet has gone in');
  assert.equal(keys(), 'theirs', 'the keys are the other app’s again');
  // A window that has lost the keys is not told so here (see keys in screen.mjs).
  await (await app.part('sheet')).evaluate(() => document.activeElement.blur()); await rest(150);
  await ask({ do: 'put', to: 'here', text: 'from the film' }); await ask({ do: 'put', to: 'here', text: 'and one more' });
  assert.deepEqual((await kept(gears)).slice(3, 6), ['li three', 'li from the film', 'li and one more']);
});

test('words are carried from the other app to a heading', async () => {
  const [x, y] = await words.evaluate(() => { const e = document.querySelector('#a'); getSelection().selectAllChildren(e); const t = document.createRange(); t.selectNodeContents(e); const b = t.getBoundingClientRect(); return [screenX + (outerWidth - innerWidth) / 2 + b.right - 8, screenY + outerHeight - innerHeight + b.top + b.height / 2]; });
  await on.point(x, y); await rest(150); on.hand('mousedown', 1); await rest(150); await on.point(x + 30, y + 12, 5); await rest(200); await on.point(1100, 450, 10); await rest(150);
  await on.point(...await name(gears), 6);
  const peek = await app.part('peek'), row = peek.locator('.heads button', { hasText: 'In the mill' });
  await row.waitFor();
  const [a, b] = await app.spot('peek', row);
  await on.point(a, b, 8); await on.point(a + 1, b); await on.point(a, b); await rest(250); on.hand('mouseup', 1);
  await until(async () => (await kept(gears)).at(-1) === 'li You feel the push.', 'one more point under it');
  await away();
});

test('what an extension of the browser sent is seen beside the name of its page for a moment, and the page opens there', async () => {
  // It was given our own folder, and makes one for the apps in it: that will do.
  const dir = join(app.home, 'Shared', 'Outline'); mkdirSync(join(app.home, 'Shared'), { recursive: true });
  const menu = () => { const f = existsSync(dir) && readdirSync(dir).find((x) => /^outlines-2-.*json$/.test(x)); return f && JSON.parse(readFileSync(join(dir, f), 'utf8')).menu.find((x) => x.id === gears.slice(2)); }, { heads } = await until(menu, 'the outline is in the menu');
  assert.deepEqual(heads.map((h) => h.text), ['To think with', 'In the mill']);
  await until(async () => (await seen()) === 'edge', 'nothing else is out');
  const t = Date.now(), at = new Date().toISOString();
  writeFileSync(join(dir, 'sent-clip-1.json'), JSON.stringify({ format: 'outline-sent/1', app: 'clip', at, items: [{ id: 'sent-one', at, outline: gears.slice(2), under: heads[0].id, kind: 'text', text: 'Turn it by hand first' }] }));
  await until(async () => (await seen()) === 'edge peek', 'it is seen'); const ms = Date.now() - t;
  assert.ok(ms < 1000, `after ${ms} ms`);
  const beside = await (await app.part('peek')).locator('.peek').innerText();
  for (const words of ['Gears', 'To think with', 'Turn it by hand first']) assert.ok(beside.includes(words), beside);
  // Its name is marked, also when that has gone again, until somebody looks.
  const marked = () => app.edge.locator(`.tab.unseen[data-to="${gears}"]`).count();
  await until(async () => (await seen()) === 'edge', 'it has gone again');
  assert.equal(await marked(), 1);
  await on.point(...await name(gears), 6); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('Turn it by hand first'), 'the page it is on');
  await until(async () => (await marked()) === 0, 'it was looked at');
  // It is lit, and so is what came “here” while the page was put away.
  assert.deepEqual((await (await app.part('sheet')).locator('.shown').allInnerTexts()).map((x) => x.trim()), ['from the film', 'and one more', 'Turn it by hand first']);
  assert.deepEqual((await kept(gears)).slice(6, 9), ['li Turn it by hand first', 'h1 In the mill', 'li big wheel: 48 teeth']);
  await away();
  await until(async () => (await seen()) === 'edge', 'it has gone');
  // When whoever sent it has it shown, it is on its page and not over that as well.
  const { at: line } = await ask({ do: 'put', to: 'Gears', text: 'and then let go' });
  await until(async () => (await seen()) === 'edge peek', 'it is seen');
  await ask({ do: 'open', at: line }); const then = Date.now();
  await until(async () => (await seen()) === 'edge sheet', 'its page, and nothing over it');
  assert.ok(Date.now() - then < 1200, `after ${Date.now() - then} ms`);
  await ask({ do: 'take back', at: line });
  await away();
  await until(async () => (await seen()) === 'edge', 'it has gone');
});

test('passages that came are seen by their words, and where they are from once', async () => {
  const from = { url: 'https://essays.localhost/gears', title: 'How gears think' };
  let page; for (const [i, quote] of ['Two wheels touch', 'count its teeth', 'nothing is lost'].entries()) ({ page } = await ask({ do: 'put', to: 'Passages', id: `passage-${i}`, quote, from }));
  await until(async () => (await seen()) === 'edge peek', 'they are seen');
  const rows = async () => (await (await app.part('peek')).locator('.peek .bit').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()), all = ['“Two wheels touch”', '“count its teeth”', '“nothing is lost” How gears think'];
  await until(async () => (await rows()).length === 3, 'all three');
  assert.deepEqual(await rows(), all);
  // The same when one rests on its name.
  await until(async () => (await seen()) === 'edge', 'they have gone');
  await on.point(...await name(page), 6);
  await until(async () => (await seen()) === 'edge peek', 'the page is beside it');
  assert.deepEqual(await rows(), all);
  await away();
});

test('another app has a page shown: at the edge, large, and as a card over the others', async () => {
  const line = (await ask({ do: 'read', at: gears })).lines.find((l) => l.text === 'three').at;
  await ask({ do: 'open', at: line });
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('three'), 'its page, at the edge');
  await away();
  await ask({ do: 'open', at: 'Gears', as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'a card');
  await until(async () => (await app.app.windows().find((w) => w.url().endsWith('as=card') && w.evaluate(() => document.body.innerText)).evaluate(() => 1)), 'it is drawn');
  await app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); });
  await until(async () => (await seen()) === 'edge', 'the card is put away');
  await ask({ do: 'open', at: 'Gears', as: 'desk' });
  await until(async () => (await seen()).includes('desk') && (await tabs()) === 'Gears*', 'the main window, with it as a tab');
  await bare();
  await until(async () => (await seen()) === 'edge', 'the desk is put away');
});

test('taken by its top, the page at the edge comes loose and floats: the same page, in one place; its name, or its own sign, docks it again', async () => {
  await away();
  const out = async () => { await on.point(...await name(gears), 4); on.hand('click', 1); await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its page, at the edge'); };
  const lines = async () => (await app.part('card')).evaluate(() => [...document.querySelectorAll('.float [data-line]')].map((x) => x.textContent).filter(Boolean));
  const sheet = await app.part('sheet'), top = async () => { const [x, y] = await app.spot('sheet', sheet.locator('.pane.main > .head')); return [x - 60, y]; };
  await out();
  // A press on its top that does not go anywhere leaves it where it is.
  const [x, y] = await top();
  await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x + 2, y + 1, 2); on.hand('mouseup', 1); await rest(250);
  assert.equal(await seen(), 'edge sheet');
  // Pulled, it comes along under the pointer, and stays where it is let go.
  on.hand('mousedown', 1); await on.point(x - 200, y + 60, 8); await on.point(520, 300, 10); on.hand('mouseup', 1);
  await until(async () => (await seen()) === 'card edge', 'it floats, and is at the edge no more');
  const card = (await app.windows()).find((w) => w.as === 'card');
  assert.ok(card.x < 520 && card.x + card.width > 520 && Math.abs(card.y - 300) < 30, `it is where it was let go: ${JSON.stringify(card)}`);
  assert.ok((await lines()).includes('one'), 'with its lines');
  assert.equal(await app.side((s) => s.cards.size), 1);
  // Taken by its bar and let go on its own name: it is out at the edge again, to write in, and stays there.
  const first = await app.part('card');
  await on.point(...await app.spot('card', first.locator('.float')), 4);
  const [hx, hy] = await app.spot('card', first.locator('.hold')), [nx, ny] = await name(gears);
  await on.point(hx - 40, hy, 4); on.hand('mousedown', 1); await on.point(nx - 220, ny, 10); await on.point(nx, ny, 8); await rest(120); on.hand('mouseup', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one') && keys() === 'ours', 'let go on its name, it is docked, with the keys');
  assert.equal(await app.side((s) => s.cards.size), 0);
  await on.point(600, 700, 6); await rest(1200);
  assert.equal(await seen(), 'edge sheet', 'and it does not go back by itself');
  { const [tx, ty] = await top(); await on.point(tx, ty, 4); on.hand('mousedown', 1); await on.point(tx - 200, ty + 60, 8); await on.point(520, 300, 10); on.hand('mouseup', 1); await until(async () => (await seen()) === 'card edge', 'pulled loose once more'); }
  // Its name at the edge: it is out there again, and floats no more.
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'pressed, its name docks it');
  assert.equal(await app.side((s) => s.cards.size), 0);
  // The sign for floating does the same as pulling it, and leaves no second one at the edge.
  await on.point(...await app.spot('sheet', sheet.locator('.pane.main h1').first()), 4);
  await on.point(...await app.spot('sheet', sheet.locator('.act[aria-label="Pop out"]')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'card edge', 'floated by its sign, it is at the edge no more');
  // And the sign on what floats docks it.
  const floats = await app.part('card');
  await on.point(...await app.spot('card', floats.locator('.float')), 4);
  await on.point(...await app.spot('card', floats.locator('.hold .act[aria-label="Dock"]')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its sign docks it');
  assert.equal(await app.side((s) => s.cards.size), 0);
  await away();
});

test('the settings are a panel of the main window: the gear and Aa turn to their leaf of it, a box in them is written in, Escape leaves what is written, and its × shuts it, and the window that held nothing else', async () => {
  await away();
  const leaf = (d) => d.evaluate(() => { const l = document.querySelector('.settings > .looks'); return l && !l.hidden ? l.dataset.leaf : ''; });
  await on.point(...await app.spot('edge', app.edge.locator('.tab.set')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'desk edge', 'the main window, and no page at the edge');
  const desk = await app.part('desk');
  await until(async () => (await tabs()) === '' && (await panel()) === 'looks' && (await leaf(desk)) === 'where', 'storage and sync, in the panel');
  assert.equal(await desk.locator('.slothead h2').innerText(), 'Settings'); assert.ok(await desk.locator('.nothing .begin').isVisible(), 'beside it, with no tab: a quiet word and “New outline”');
  await on.point(...await app.spot('edge', app.edge.locator('.tab.how')), 4); on.hand('click', 1);
  await until(async () => (await panel()) === 'looks' && (await leaf(desk)) === 'looks', 'the same panel, turned to Appearance');
  assert.equal(await seen(), 'desk edge', 'and never a window of their own');
  await desk.evaluate(() => { const f = document.querySelector('.looks select.typeface'); f.value = '+'; f.dispatchEvent(new Event('change')); });
  const box = desk.locator('.looks input.font'); await box.waitFor();
  await on.point(...await app.spot('desk', box), 4); on.hand('click', 1); await rest(300); on.hand('type', 'Geo');
  await until(async () => (await box.inputValue()) === 'Geo', 'typed in the box');
  // Escape while something is written in a box of theirs is that box's.
  on.hand('key', 'Escape'); await rest(250); assert.equal(await panel(), 'looks'); assert.equal(await seen(), 'desk edge');
  await on.point(...await app.spot('desk', desk.locator('.slot .act[aria-label="Close panel"]')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge', 'shut by its ×, and the window, which held nothing else');
});

test('the page is pulled wider and taller at its sides, with no sign pressed for it, also under names at the top of the screen', async () => {
  await away();
  const sheet = await app.part('sheet');
  const box = () => sheet.evaluate(() => { const r = document.querySelector('.desk').getBoundingClientRect(); return { x: Math.round(screenX + r.x), y: Math.round(screenY + r.y), w: Math.round(r.width), h: Math.round(r.height), tall: document.documentElement.dataset.tall }; });
  const pull = async (x, y, dx, dy) => { await on.point(x, y, 4); await rest(120); on.hand('mousedown', 1); await on.point(x + dx, y + dy, 8); on.hand('mouseup', 1); await rest(300); };
  try {
    await app.own({ side: 'top', tall: 'fits', width: 460 }); await rest(400);
    await on.point(...await name(gears), 4); on.hand('click', 1);
    await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its page, under the names');
    await rest(400);
    const a = await box(), edge = (await app.windows()).find((w) => w.as === 'edge');
    assert.equal(a.tall, 'fits'); assert.ok(Math.abs(a.y - (edge.y + edge.height)) < 3, 'it hangs right under the names');
    // Its foot, a few pixels outside it.
    await pull(a.x + a.w / 2, a.y + a.h + 4, 0, 90);
    const b = await box(); assert.equal(b.tall, 'hand'); assert.ok(Math.abs(b.h - a.h - 90) < 8, `taller by what it was pulled: ${a.h} to ${b.h}`); assert.equal(b.y, a.y);
    // Both its sides, each its own way.
    await pull(b.x + b.w + 4, b.y + b.h / 2, 70, 0);
    const c = await box(); assert.ok(Math.abs(c.w - b.w - 70) < 8 && Math.abs(c.x - b.x) < 3, `wider at the right: ${JSON.stringify([b, c])}`);
    await pull(c.x - 4, c.y + c.h / 2, -50, 0);
    const d = await box(); assert.ok(Math.abs(d.w - c.w - 50) < 8 && Math.abs(d.x + d.w - c.x - c.w) < 3, `wider at the left: ${JSON.stringify([c, d])}`);
    // Where it hangs it is not pulled: there is nothing to take hold of.
    assert.equal(await sheet.evaluate(() => [...document.querySelectorAll('.desk > .side[data-y="-1"]')].filter((el) => el.offsetWidth).length), 0);
    // At the right of the screen its top is free: it is pulled there too, by the side and by the corner.
    await app.side((s) => s.tuck()); await app.own({ side: 'right', tall: 'fits', width: 460 }); await rest(400);
    await on.point(...await name(gears), 4); on.hand('click', 1);
    await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its page, at the right');
    await rest(400);
    assert.equal(await sheet.evaluate(() => [...document.querySelectorAll('.desk > .side[data-y="-1"]')].filter((el) => el.offsetWidth).map((el) => el.dataset.x).sort().join()), '-1,0', 'its top side and its free top corner');
    const e = await box(); assert.ok(e.y > 60, `there is room over it: ${e.y}`);
    await pull(e.x + 6, e.y + 1, -30, -40);
    const f = await box(); assert.ok(Math.abs(e.y - f.y - 40) < 8 && Math.abs(f.w - e.w - 30) < 8 && Math.abs(f.y + f.h - e.y - e.h) < 4, `taller and wider from its top corner: ${JSON.stringify([e, f])}`);
  } finally {
    await app.side((s) => s.tuck()); await app.own({ side: 'right', tall: 'fits', width: 460 }); await rest(400); await away();
  }
});

test('a document of the hub’s opens at its heading: at the edge, over the other apps, and a link in it leads on', async () => {
  const at = (as, words) => async () => { const w = app.app.windows().find((x) => x.url().endsWith(`as=${as}`)), b = w && await w.evaluate((t) => { const h = [...document.querySelectorAll('.theirs :is(h1, h2)')].find((x) => x.textContent === t); return h ? h.getBoundingClientRect().top - h.closest('.page').getBoundingClientRect().top : null; }, words); return b !== null && b !== undefined && b > -4 && b < 160; };
  await app.side((s) => s.sheet('hub:Sea/tides.md#spring-tide'));
  await until(at('sheet', 'Spring tide'), 'the heading stands at the top of the sheet');
  await away();
  const [thing] = (await ask({ do: 'find', q: 'tides' })).hits;
  await ask({ do: 'open', at: thing.at, as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'a card');
  const card = await app.part('card');
  await card.locator('.theirs a', { hasText: 'boats' }).waitFor();
  await on.point(...await app.spot('card', card.locator('.theirs a', { hasText: 'boats' })), 5); on.hand('click', 1);
  await until(at('sheet', 'At anchor'), 'the other document, at the edge');
  await app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); });
  await away();
});

test('a page is sent to another app from where it leaves', async () => {
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()).includes('sheet'), 'the sheet');
  const sheet = await app.part('sheet');
  await until(() => keys() === 'ours', 'the keys go to it');
  await on.point(...await app.spot('sheet', sheet.locator('.act[aria-label="Share or export"]')), 5); on.hand('click', 1);
  await on.point(...await app.spot('sheet', sheet.getByText('To PiP Player')), 5); on.hand('click', 1);
  const m = await until(() => got.at(-1), 'the player has it');
  assert.deepEqual([m.do, m.as, m.title, m.from.at], ['put', 'outline', 'Gears', gears]);
  assert.match(m.md, /- small wheel: 12 teeth\n- You feel the push\./);
  await away();
});

test('a page leaves as a PDF: a file in Downloads, the page’s colour to every edge of each sheet, its points as points', async () => {
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()).includes('sheet'), 'the sheet');
  const sheet = await app.part('sheet');
  await until(() => keys() === 'ours', 'the keys go to it');
  await app.own({ paperOn: '#f99e45' });
  await until(() => sheet.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() === '#f99e45'), 'the page has its colour');
  await on.point(...await app.spot('sheet', sheet.locator('.act[aria-label="Share or export"]')), 5); on.hand('click', 1);
  await on.point(...await app.spot('sheet', sheet.getByText('PDF', { exact: true })), 5); on.hand('click', 1);
  // Where downloads go here: a home made for the test has no folder named for them, so it is the home itself.
  const file = await until(() => [join(on.dir, 'Downloads', 'Gears.pdf'), join(on.dir, 'Gears.pdf')].find((f) => existsSync(f) && statSync(f).size > 1000), 'the PDF is in Downloads', 15000);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
  const sheet1 = await doc.getPage(1), ops = await sheet1.getOperatorList(), said = (await sheet1.getTextContent()).items.map((i) => i.str).join(' ');
  assert.match(said, /In the mill[^]*big wheel: 48 teeth/);
  // The first thing drawn on the sheet is the page's colour over all of it: no margin of the paper's own is left white.
  const fill = ops.fnArray.indexOf(pdfjs.OPS.setFillRGBColor), path = ops.fnArray.indexOf(pdfjs.OPS.constructPath);
  assert.equal(ops.argsArray[fill][0], '#f99e45');
  assert.deepEqual([...Object.values(ops.argsArray[path][2])].map(Math.round), [0, 0, 816, 1056], 'the whole sheet, 8.5 by 11 inches');
  // A point has its mark before it: a list in the PDF, not lines set in.
  const tree = JSON.stringify(await sheet1.getStructTree());
  assert.match(tree, /"role":"LI"/);
  await app.own({ paperOn: '' });
  await away();
});

test('a film plays by itself to its end; put away, it rests, also one that is heard: no window comes for it', async () => {
  // Of more than a megabyte or two: what a window reads at an address of the app's own is taken for whole where it ends.
  const film = Buffer.from(await recorded(words, { secs: 2.6, noisy: true, wide: 320, tall: 180 }), 'base64'), at = join(on.dir, 'noise.webm'); writeFileSync(at, film); assert.ok(film.length > 2 << 20, `${film.length}`);
  const { page } = await ask({ do: 'put', to: 'Films', file: at, title: 'Noise' }), sheet = await app.part('sheet'), now = () => sheet.evaluate(() => { const v = document.querySelector('.pane.main figure.film video'); return v && { t: v.currentTime, rests: v.paused, muted: v.muted }; });
  await app.own({ stay: true }); await app.side((s, to) => s.sheet(to), page);
  assert.ok((await until(async () => { const v = await now(); return v && v.t > 2.2 && v; }, 'it plays to its end', 9000)).muted);
  await app.side((s) => s.tuck()); await until(async () => (await now()).rests, 'it rests'); await rest(300); const { t } = await now(); await rest(300); assert.equal((await now()).t, t);
  await app.side((s, to) => s.sheet(to), page); await until(async () => !(await now()).rests, 'it goes on');
  await on.point(...await app.spot('sheet', sheet.locator('.pane.main figure.film')), 4); on.hand('click', 1); await until(async () => !(await now()).muted, 'it is heard');
  noise = await sheet.evaluate(() => document.querySelector('.pane.main figure.film').dataset.thing);
  // Put away while it is heard, it is paused where it was: nothing goes floating over the other apps by itself, and the next press goes on from there.
  await app.side((s) => s.tuck()); await until(async () => (await seen()) === 'edge', 'the page has gone'); await rest(700);
  assert.equal(await seen(), 'edge', 'and no window came for the film'); assert.ok(await sheet.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused)), 'it is paused');
  await app.own({ stay: false });
});

test('a film that floats has its × over it, and Escape closes it once it has the keys; an address of the web opens in the browser, in no window of ours', async () => {
  const float = async () => { await app.side((s, id) => s.float({ lines: [], things: [id] }, 320, 220), noise); await until(async () => (await seen()) === 'card edge', 'it floats'); return app.part('card'); }, plays = (card) => until(() => card.evaluate(() => { const v = document.querySelector('.screen video'); return !!v && !v.paused && v.currentTime > .2; }), 'it plays there');
  let card = await float(); await on.point(...await app.spot('card', card.locator('figure.film')), 4); on.hand('click', 1); await plays(card);
  assert.deepEqual(await card.evaluate(() => [[17, 17], [3, 3]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return e?.closest('button')?.getAttribute('aria-label') ?? e?.className; })), ['Close', 'side'], 'its × lies over the film, in from the corner that the window is pulled larger by');
  if (process.env.SHOTS) on.shot(join(process.env.SHOTS, 'film-card.png'));
  on.hand('key', 'Escape'); await until(async () => (await seen()) === 'edge', 'Escape closed it');
  // The second press of a double press does nothing to a film: this one is a press of its own, so it waits out that half second.
  card = await float(); await rest(600); await on.point(...await app.spot('card', card.locator('figure.film')), 4); on.hand('click', 1); await plays(card);
  await on.point(...await app.spot('card', card.locator('.hold [aria-label="Close"]')), 4); on.hand('click', 1); await until(async () => (await seen()) === 'edge', 'its × closed it');
  // The large window had room for a page of the web beside the outline: it goes to one's own browser now.
  await away();
  await app.app.evaluate(({ shell }) => { globalThis.went = []; shell.openExternal = async (u) => { globalThis.went.push(u); }; });
  await app.side((s, to) => s.desk(to), gears); const desk = await app.part('desk'); await until(async () => (await seen()) === 'desk edge', 'the large window is there');
  await app.side((s) => { s.large.part.go('https://mills.example/dordrecht'); s.large.part.go('web:https://mills.example/kept'); }); await until(() => app.app.evaluate(() => globalThis.went.length === 2), 'the browser was asked');
  assert.deepEqual([await app.app.evaluate(() => globalThis.went), await desk.locator('.desk > .pane').count(), (await seen())], [['https://mills.example/dordrecht', 'https://mills.example/kept'], 1, 'desk edge']);
  await bare(); await until(async () => (await seen()) === 'edge', 'its tabs closed, the main window is put away');
});

test('when one goes to another app the page grows faint, stays, or goes, as one wants it', async () => {
  const sheet = await app.part('sheet'), much = () => sheet.evaluate(() => Number(getComputedStyle(document.querySelector('.desk')).opacity)), out = async () => { await on.point(...await name(gears), 4); on.hand('click', 1); await until(async () => (await seen()).includes('sheet') && keys() === 'ours', 'the sheet has the keys'); }, off = async () => { await on.point(400, 500, 6); on.hand('click', 1); await until(() => keys() === 'theirs', 'the other app has the keys'); };
  await app.own({ stay: true, faint: true }); await out(); assert.equal(await much(), 1); await off();
  await until(async () => (await much()) < .5, 'it is faint'); assert.equal(await seen(), 'edge sheet');
  await on.point(...await app.spot('sheet', sheet.locator('.pane.main h1')), 4); await until(async () => (await much()) === 1, 'under the pointer it is as it was');
  // What floats does as the page does: faint in the other app, clear under the pointer, and clear when one is in Outline.
  await ask({ do: 'open', at: 'Gears', as: 'card' }); await until(async () => (await seen()).includes('card'), 'a card');
  const card = await app.part('card'), faint = () => card.evaluate(() => Number(getComputedStyle(document.querySelector('.float')).opacity));
  await off(); await until(async () => (await faint()) < .5, 'the card is faint in the other app');
  await on.point(...await app.spot('card', card.locator('.float')), 4); await until(async () => (await faint()) === 1, 'under the pointer the card is clear');
  // Written in, it is Outline one is in: it stays clear when the pointer has gone from it.
  await app.side((s) => { for (const c of s.cards.values()) c.w.shell.show(true); }); await until(() => app.side((s) => [...s.keyed].some((w) => s.cards.has(w))), 'the card has the keys'); await on.point(300, 860, 6); await rest(900);
  assert.equal(await faint(), 1, 'a floating page one writes in is not faint');
  await app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); }); await on.point(300, 860, 4);
  await app.own({ faint: false }); await app.side((s) => s.tuck()); await out(); await off(); await rest(300); assert.deepEqual([await seen(), await much()], ['edge sheet', 1]);
  await app.own({ stay: false, faint: true }); await app.side((s) => s.tuck()); await out(); await off(); await until(async () => (await seen()) === 'edge', 'it has gone back to the side');
});

test('with Ctrl held on the way onto it, what stays lets presses through, and still does once the key is let go: the press beneath is a plain one', async () => {
  const sheet = await app.part('sheet'), glass = () => sheet.evaluate(() => document.documentElement.hasAttribute('data-through'));
  try {
    // Wide enough to lie over the other app's page.
    await app.own({ stay: true, faint: true, width: 700 }); await app.side((s) => s.tuck()); await rest(300);
    await on.point(...await name(gears), 4); on.hand('click', 1); await until(async () => (await seen()).includes('sheet') && keys() === 'ours', 'the sheet has the keys');
    await on.point(400, 500, 6); on.hand('click', 1); await until(() => keys() === 'theirs', 'the other app has the keys');
    await words.evaluate(() => { window.got = []; addEventListener('mousedown', (e) => window.got.push([e.ctrlKey, e.metaKey, e.button])); });
    const b = (await app.windows()).find((w) => w.as === 'sheet'), at = [b.x + 120, 400];
    assert.ok(at[0] > 100 && at[0] < 1000, 'the page lies over the other app there');
    // Without the key the press is the page's own.
    await on.point(...at, 6); await rest(150); assert.equal(await glass(), false);
    await on.point(300, 500, 6);
    on.hand('keydown', 'ctrl'); await on.point(at[0] - 6, at[1], 4); await on.point(...at, 4);
    await until(glass, 'held over it, it is glass');
    on.hand('keyup', 'ctrl'); await rest(250);
    assert.equal(await glass(), true, 'and stays so when the key is let go');
    on.hand('click', 1);
    await until(() => words.evaluate(() => window.got.length === 1), 'the press went to the app beneath');
    assert.deepEqual(await words.evaluate(() => window.got[0]), [false, false, 0], 'a plain press: no key in it');
    assert.equal(keys(), 'theirs');
    // Left, it is itself again: also when the pointer is only beside the page, in the tall window it stands in.
    const beside = await sheet.evaluate(() => { const r = document.querySelector('.desk').getBoundingClientRect(), x = Math.round(screenX + r.x + 120); return r.top > 120 ? [x, Math.round(screenY + r.top - 60)] : [x, Math.round(screenY + r.bottom + 60)]; });
    assert.ok(beside[1] > 0 && beside[1] < 890, `there is room over the page or under it: ${beside}`);
    await on.point(...beside, 8);
    await until(async () => !(await glass()), 'the pointer has left it: it is there for the pointer again');
    await on.point(...at, 6); await rest(300); assert.equal(await glass(), false, 'and come back without the key, it is not glass');
    await on.point(300, 860, 8);
  } finally {
    on.hand('keyup', 'ctrl'); await app.side((s) => s.tuck()); await app.own({ stay: false, faint: true, width: 460 }); await rest(300); await away();
  }
});

test('the main window has tabs: what is opened is one of them, asked for again it is gone to, and the last one closed puts the window away', async () => {
  await away();
  await on.point(...await app.spot('edge', app.edge.locator('.tab.all')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'desk edge' && (await tabs()) === '' && (await panel()) === 'wall', 'the Library, as a panel, and no tab yet');
  await until(() => keys() === 'ours', 'it has the keys');
  // A name pressed while one works in it is a tab there, not a page at the edge; pressed again, the same tab.
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await tabs()) === 'Gears*' && (await panel()) === 'wall', 'a tab, and the panel stays beside it');
  assert.equal(await seen(), 'desk edge');
  assert.ok((await shown('desk')).includes('one'), 'with its lines');
  await on.point(...await app.spot('edge', app.edge.locator('.tab.all')), 4); on.hand('click', 1); await rest(400); assert.equal(await panel(), 'wall', 'the Library again: the panel it has'); assert.equal(await tabs(), 'Gears*');
  await on.point(...await name(gears), 4); on.hand('click', 1); await rest(400); assert.equal(await tabs(), 'Gears*', 'and no second one');
  // Another outline is another tab; the panel is shut by its own tab in the bar, which is small again.
  ({ page: cogs } = await ask({ do: 'put', to: 'Cogs', md: '- a cog' })); await app.side((s, to) => s.desk(to), cogs);
  await until(async () => (await tabs()) === 'Gears,Cogs*' && (await panel()) === 'wall', 'two tabs, the panel still open');
  const desk = await app.part('desk'), fixed = desk.locator('.fixedtab[data-panel="wall"]'), wide = async () => (await fixed.boundingBox()).width;
  const open = await wide(); await on.point(...await app.spot('desk', fixed), 4); on.hand('click', 1); await until(async () => (await panel()) === '', 'pressed again, it is shut'); await rest(300);
  assert.ok(await wide() < 40 && open > 70, `small when shut, a tab with its name when open: ${await wide()}, ${open}`); assert.equal(await tabs(), 'Gears,Cogs*');
  assert.equal(await desk.locator('.fixedtab .tabshut').count(), 0, 'and neither is closed out of the bar');
  await on.point(...await app.spot('desk', desk.locator('.pane.main:not([hidden]) .paper')), 4); on.hand('click', 1); await rest(200);
  // The keys: the next and the one before, and the one in front closed.
  on.hand('key', 'ctrl+shift+bracketright'); await until(async () => (await tabs()) === 'Gears*,Cogs', 'the next one, around');
  on.hand('key', 'ctrl+shift+bracketleft'); await until(async () => (await tabs()) === 'Gears,Cogs*', 'and back');
  on.hand('key', 'ctrl+w'); await until(async () => (await tabs()) === 'Gears*', 'closed, its neighbour is in front');
  on.hand('key', 'Escape'); await rest(300); assert.equal(await seen(), 'desk edge', 'Escape does not put the window away');
  on.hand('key', 'ctrl+w'); await until(async () => (await seen()) === 'edge', 'the last one closed, the window is put away');
  // With it away, a name is the page at the edge, as ever.
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its page, at the edge');
  await away();
});

test('a tab is moved along the bar, and pulled out of it floats over the other apps; its Dock puts it back as a tab, also when the main window was closed meanwhile', async () => {
  await away();
  await app.side((s, to) => s.desk(to), gears); await app.side((s, to) => s.desk(to), cogs);
  await until(async () => (await seen()) === 'desk edge' && (await tabs()) === 'Gears,Cogs*', 'two tabs');
  const desk = await app.part('desk'), tab = (name) => app.spot('desk', desk.locator('.tabrow .tabstop', { hasText: name }));
  // Along the bar: past the middle of its neighbour, they change places.
  { const [x, y] = await tab('Cogs'), [gx] = await tab('Gears'); await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x - 20, y, 4); await on.point(gx - 12, y, 8); on.hand('mouseup', 1); }
  await until(async () => (await tabs()) === 'Cogs*,Gears', 'moved before the other');
  assert.equal(await seen(), 'desk edge');
  // Out of the bar: it floats where it was let go, and is no tab any more.
  { const [x, y] = await tab('Gears'); await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x + 10, y + 50, 6); await on.point(520, 420, 10); on.hand('mouseup', 1); }
  await until(async () => (await seen()) === 'card desk edge' && (await tabs()) === 'Cogs*', 'it floats, and its tab is gone');
  const card = await app.part('card'), box = (await app.windows()).find((w) => w.as === 'card');
  assert.ok(box.x < 520 && box.x + box.width > 520 && Math.abs(box.y - 420) < 40, `where it was let go: ${JSON.stringify(box)}`);
  assert.equal(await card.locator('.cardname').innerText(), 'Gears', 'with its name on it');
  // Docked while the main window is open: a tab again, and nothing floats.
  // The window that floats now: one popped out later may be another than the first (a spare one waits for it), so it is looked for each time.
  const floats = async () => { for (const w of app.app.windows().filter((x) => x.url().endsWith('as=card'))) if (await w.evaluate(() => !!document.querySelector('.cardname')?.textContent).catch(() => false)) return w; return card; };
  const dock = async () => { const card = await floats(); await on.point(...await app.spot('card', card.locator('.float')), 4); await on.point(...await app.spot('card', card.locator('.hold .act[aria-label="Dock"]')), 4); on.hand('click', 1); };
  await dock();
  await until(async () => (await seen()) === 'desk edge' && (await tabs()) === 'Cogs,Gears*', 'docked, it is a tab');
  // Popped out by its sign, and docked with the main window closed: it was a tab, and is one again, in that window opened for it.
  await on.point(...await app.spot('desk', desk.locator('.pane:not([hidden]) .act[aria-label="Pop out"]')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'card desk edge' && (await tabs()) === 'Cogs*', 'popped out');
  await app.side((s) => { const t = s.large.part.desk.tabs; while (t.all.length) t.close(); });
  await until(async () => (await seen()) === 'card edge', 'the main window is closed, and what floats stays');
  await dock();
  await until(async () => (await seen()) === 'desk edge' && (await tabs()) === 'Gears*' && (await shown('desk')).includes('one'), 'docked, it is a tab again');
  await bare(); await away();
});

test('the Library and the settings are always in the bar of the main window, small; pressed, each is a panel beside the page in front, a third of the window, with a head and a × of its own; the one takes the other’s place; what is pressed in the Library opens in the main area; its divider is pulled, and how wide it was left is kept', async () => {
  await away();
  await app.side((s, to) => s.desk(to), gears); await until(async () => (await seen()) === 'desk edge' && (await tabs()) === 'Gears*', 'the main window');
  const desk = await app.part('desk'), fixed = (k) => desk.locator(`.fixedtab[data-panel="${k}"]`), press = async (el) => { await on.point(...await app.spot('desk', el), 4); on.hand('click', 1); };
  const box = (sel) => desk.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(r.left), w: Math.round(r.width), r: Math.round(r.right) }; }, sel);
  // Both are there, small, at the right end, after the tabs; neither has a ×.
  assert.equal(await panel(), '');
  for (const [k, says] of [['wall', 'Library'], ['looks', 'Settings']]) { assert.equal(await fixed(k).getAttribute('aria-label'), says); assert.equal(await fixed(k).getAttribute('title'), says); assert.ok((await fixed(k).boundingBox()).width < 40, `${says} is small`); }
  assert.ok((await box('.fixedtab[data-panel="wall"]')).x > (await box('.tabrow .tabstop')).r && (await box('.fixedtab[data-panel="looks"]')).x >= (await box('.fixedtab[data-panel="wall"]')).r, 'the tabs, then the Library, then the settings');
  assert.equal(await desk.locator('.fixedtab .tabshut').count(), 0);
  // The Library: a third of the window at the right, the page beside it; the keys are in its field.
  const whole = (await box('.pane.main:not([hidden])')).w;
  await press(fixed('wall')); await until(async () => (await panel()) === 'wall', 'the Library, in its panel');
  const third = (await box('.slot')).w, row = (await box('.deskrow')).w;
  assert.ok(Math.abs(third - row / 3) <= 2, `a third of the window: ${third} of ${row}`); assert.ok(Math.abs((await box('.pane.main:not([hidden])')).w + third + 1 - whole) <= 2, 'and the page has the rest');
  assert.ok((await box('.slot')).x > (await box('.pane.main:not([hidden])')).x, 'at the right');
  assert.equal(await desk.locator('.slothead h2').innerText(), 'Library'); await until(async () => (await fixed('wall').boundingBox()).width > 70, 'its tab is a tab with its name now');
  await until(() => desk.evaluate(() => document.activeElement?.closest('.slot') && document.activeElement.tagName === 'INPUT'), 'the keys are in its field');
  // An outline pressed in it is a tab in the main area; the panel stays.
  await press(desk.locator(`.slot .wall button.librow[data-to="${cogs}"]`).first());
  await until(async () => (await tabs()) === 'Gears,Cogs*' && (await shown('desk')).includes('a cog'), 'a tab, in the main area'); assert.equal(await panel(), 'wall', 'and the panel stays open');
  await press(desk.locator('.tabrow .tabstop', { hasText: 'Gears' })); await until(async () => (await tabs()) === 'Gears*,Cogs', 'another tab'); assert.equal(await panel(), 'wall', 'the panel stays as the tabs change');
  // The settings take its place: one panel.
  await press(fixed('looks')); await until(async () => (await panel()) === 'looks', 'the settings instead');
  assert.equal(await desk.locator('.slothead h2').innerText(), 'Settings'); assert.equal(await desk.locator('.slot .wall').count(), 0); await until(async () => (await fixed('wall').boundingBox()).width < 40, 'the Library’s tab is small again');
  assert.equal((await box('.slot')).w, third, 'as wide as the other was');
  // Escape with the keys in it, and nothing being written, shuts it.
  await desk.locator('.slot .act[aria-label="Close panel"]').focus(); on.hand('key', 'Escape'); await until(async () => (await panel()) === '', 'shut by Escape');
  assert.equal(await tabs(), 'Gears*,Cogs'); assert.equal(await seen(), 'desk edge'); assert.equal((await box('.pane.main:not([hidden])')).w, whole, 'the page has the window again');
  // Ctrl/⌘K: the Library, to look in; Escape first clears what is looked for, then shuts it; Ctrl/⌘W with the keys in it shuts it, not a tab.
  on.hand('key', 'ctrl+k'); await until(async () => (await panel()) === 'wall', 'the Library by its key'); await rest(200); on.hand('type', 'cog');
  await until(() => desk.evaluate(() => document.querySelector('.slot .wall input').value === 'cog'), 'looked for');
  on.hand('key', 'Escape'); await until(() => desk.evaluate(() => document.querySelector('.slot .wall input').value === ''), 'cleared first'); assert.equal(await panel(), 'wall');
  on.hand('key', 'ctrl+w'); await until(async () => (await panel()) === '', 'shut by the key that closes'); assert.equal(await tabs(), 'Gears*,Cogs', 'and no tab was closed');
  // The divider: pulled, the panel is wider; shut and opened again, as wide as it was left; pressed twice, a third again.
  await press(fixed('wall')); await until(async () => (await panel()) === 'wall', 'open again');
  { const [x, y] = await app.spot('desk', desk.locator('.slotbar')); await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x - 60, y, 6); await on.point(x - 150, y, 8); on.hand('mouseup', 1); }
  await until(async () => Math.abs((await box('.slot')).w - third - 150) <= 4, 'wider by as much as it was pulled');
  const left = (await box('.slot')).w; await press(fixed('wall')); await until(async () => (await panel()) === '', 'shut'); await press(fixed('looks')); await until(async () => (await panel()) === 'looks', 'the other one');
  assert.equal((await box('.slot')).w, left, 'as wide as it was left');
  assert.equal(await desk.evaluate(() => [...document.querySelectorAll('.slotbar *')].length + (getComputedStyle(document.querySelector('.slotbar'), '::before').content === 'none' ? 0 : 1)), 0, 'and no mark is drawn on what is pulled');
  await desk.locator('.slotbar').dblclick(); await until(async () => (await box('.slot')).w === third, 'a third again');
  // Its own ×.
  await press(desk.locator('.slot .act[aria-label="Close panel"]')); await until(async () => (await panel()) === '', 'shut by its ×'); assert.equal(await seen(), 'desk edge', 'the window stays: it has tabs');
  await bare(); await away();
});

test('the page at the edge has the same tabs over it: the outline whose name was pressed in front, another by its tab, one closed there closed everywhere; the Library and the settings by their small tabs, in the page itself', async () => {
  await away();
  await on.point(...await name(gears), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('one'), 'its page, at the edge');
  const sheet = await app.part('sheet'), press = async (el) => { await on.point(...await app.spot('sheet', el), 4); on.hand('click', 1); };
  const bar = () => sheet.evaluate(() => [...document.querySelectorAll('.edgebar .tabrow .tabstop')].map((t) => `${t.textContent}${t.getAttribute('aria-selected') === 'true' ? '*' : ''}`).join());
  const list = () => app.side((s) => s.tabs().map((t) => t.name).join()), open = (k) => sheet.locator(`.edgebar .fixedtab[data-panel="${k}"]`).getAttribute('aria-expanded');
  await until(async () => (await bar()) === 'Gears*' && (await list()) === 'Gears', 'it is a tab, the one in front');
  // Another name: another tab, in the one list.
  await on.point(...await name(cogs), 4); on.hand('click', 1);
  await until(async () => (await bar()) === 'Gears,Cogs*' && (await shown('sheet')).includes('a cog'), 'a second tab, in front'); assert.equal(await list(), 'Gears,Cogs');
  await press(sheet.locator('.edgebar .tabstop', { hasText: 'Gears' })); await until(async () => (await bar()) === 'Gears*,Cogs' && (await shown('sheet')).includes('one'), 'the other page, by its tab');
  assert.equal(await seen(), 'edge sheet', 'in the page at the edge, and no other window');
  // The Library by its small tab: in the page itself, no panel beside; pressed again, the page that was there.
  assert.ok((await sheet.locator('.edgebar .fixedtab[data-panel="wall"]').boundingBox()).width < 40 && (await sheet.locator('.edgebar .fixedtab[data-panel="looks"]').boundingBox()).width < 40, 'both small');
  await press(sheet.locator('.edgebar .fixedtab[data-panel="wall"]'));
  await until(async () => (await open('wall')) === 'true' && (await sheet.locator('.pane.main .wall').isVisible()), 'the Library, where the page was');
  assert.equal(await bar(), 'Gears,Cogs', 'no outline is in front meanwhile'); assert.equal(await sheet.locator('.slot').count(), 0, 'and no panel beside it'); assert.equal(await seen(), 'edge sheet'); assert.equal(await list(), 'Gears,Cogs', 'the Library is no tab among them');
  await press(sheet.locator('.edgebar .fixedtab[data-panel="wall"]')); await until(async () => (await bar()) === 'Gears*,Cogs' && (await shown('sheet')).includes('one'), 'pressed again: back to the page');
  // The settings likewise; and a tab pressed leaves them.
  await press(sheet.locator('.edgebar .fixedtab[data-panel="looks"]')); await until(async () => (await open('looks')) === 'true' && (await sheet.locator('.pane.main .settings .looks').isVisible()), 'the settings, where the page was');
  await press(sheet.locator('.edgebar .tabstop', { hasText: 'Cogs' })); await until(async () => (await bar()) === 'Gears,Cogs*' && (await shown('sheet')).includes('a cog') && (await open('looks')) === 'false', 'a tab pressed: its page');
  // Closed here, closed everywhere; the one beside it is shown.
  await press(sheet.locator('.edgebar .tabstop', { hasText: 'Cogs' }).locator('.tabshut'));
  await until(async () => (await bar()) === 'Gears*' && (await list()) === 'Gears' && (await shown('sheet')).includes('one'), 'closed, here and in the list');
  // And the main window, opened, has that list.
  await away0(); await app.side((s) => s.desk()); await until(async () => (await seen()) === 'desk edge' && (await tabs()) === 'Gears*', 'the main window has the same tabs');
  await bare(); await away();
});

test('what floats has its × in sight, also over a film that plays, and Escape closes it once nothing is being written in it', async (t) => {
  t.after(bare);
  await away();
  await ask({ do: 'open', at: 'Gears', as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'a card');
  let card = await app.part('card');
  // The pencil is in a line: the first Escape puts it down, the second closes the window.
  await on.point(...await app.spot('card', card.getByText('one', { exact: true })), 4); on.hand('click', 1);
  await until(() => card.evaluate(() => !!document.activeElement?.isContentEditable), 'the pencil is in it');
  on.hand('key', 'Escape'); await until(() => card.evaluate(() => !document.activeElement?.isContentEditable), 'put down'); await rest(250);
  assert.equal(await seen(), 'card edge', 'and it is still there');
  on.hand('key', 'Escape'); await until(async () => (await seen()) === 'edge', 'Escape closes it');
  // A film: pressed, it plays, and its × is still what is pressed at its corner.
  const film = (await ask({ do: 'find', q: 'Noise' })).hits.find((x) => /^t:/.test(x.at) || x.kind === 'film') ?? (await ask({ do: 'find', q: 'Noise' })).hits[0];
  await ask({ do: 'open', at: film.at, as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'the film floats');
  card = await app.part('card');
  await on.point(...await app.spot('card', card.locator('figure.film')), 4); on.hand('click', 1);
  await until(() => card.evaluate(() => { const v = document.querySelector('.screen video'); return !!v && !v.paused; }), 'it plays', 9000);
  await on.point(...await app.spot('card', card.locator('.float')), 4); await rest(300);
  const x = await card.evaluate(() => { const b = document.querySelector('.hold .act[aria-label="Close"]'), r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { top: b.contains(top) || top?.className, seen: Number(getComputedStyle(b).opacity) }; });
  assert.deepEqual(x, { top: true, seen: 1 }, 'the × lies over the film, in sight');
  await on.point(...await app.spot('card', card.locator('.hold .act[aria-label="Close"]')), 4); on.hand('click', 1);
  await until(async () => (await seen()) === 'edge', 'closed by its ×');
});

/** The viewers that are open, the oldest first: each a window of its own. `page`: its window, for Playwright. */
const viewers = async () => {
  const all = await app.side((s) => [...s.cards.values()].filter((c) => c.part.viewer).sort((a, b) => a.n - b.n).map((c) => { c.w.document.documentElement.dataset.n = String(c.n); return { n: c.n, away: !!c.away, name: c.part.viewer.name, fills: !!c.small, x: c.w.screenX, y: c.w.screenY, w: c.w.innerWidth, h: c.w.innerHeight }; }));
  const pages = new Map(); for (const w of app.app.windows()) if (w.url().endsWith('as=card')) { const n = await w.evaluate(() => (document.querySelector('.float.view') ? document.documentElement.dataset.n : '')).catch(() => ''); if (n) pages.set(Number(n), w); }
  return all.map((v) => ({ ...v, page: pages.get(v.n) }));
};
/** Where the middle of something in a viewer is on the screen. */
const inView = async (v, sel) => { const [x, y] = await v.page.evaluate(() => [screenX, screenY]), r = await v.page.locator(sel).first().boundingBox({ timeout: 8000 }); return [x + r.x + r.width / 2, y + r.y + r.height / 2]; };
const png = (c) => words.evaluate((c) => { const v = document.createElement('canvas'); v.width = 600; v.height = 400; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 600, 400); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(60, 60, 200, 120); return v.toDataURL('image/png').split(',')[1]; }, c);

test('two rapid presses on an item open a viewer, a window of its own beside it; again, another one, and none takes the place of one that is open; each has its tab, which puts it away and shows it; it leaves the main window’s bounds, fills that window when asked, and Escape closes only the one that has the keys', async (t) => {
  t.after(bare);
  await away();
  let page; for (const [name, c] of [['Quay', '#7a9a6b'], ['Jetty', '#a06b5a'], ['Mole', '#5a6ba0']]) { const at = join(on.dir, `${name}.png`); writeFileSync(at, Buffer.from(await png(c), 'base64')); ({ page } = await ask({ do: 'put', to: 'Tabbed', file: at, title: name })); }
  await app.side((s, to) => s.desk(to), page);
  await until(async () => (await seen()) === 'desk edge', 'the main window');
  const desk = await app.part('desk'), pic = (i) => desk.locator('.pane:not([hidden]) figure.picture img').nth(i), tab = desk.locator('.tabstop.viewtab'), press = async (el) => { await on.point(...await app.spot('desk', el), 4); on.hand('click', 1); };
  const twice = async (el) => { await on.point(...await app.spot('desk', el), 4); on.hand('click', '--repeat', 2, '--delay', 60, 1); }, open = async () => (await viewers()).filter((v) => !v.away), cards = async () => (await seen()).split(' ').filter((x) => x === 'card').length;
  const main = async () => (await app.windows()).find((w) => w.as === 'desk');
  await pic(0).waitFor(); assert.equal(await tabs(), 'Tabbed*');
  // One press selects it and opens nothing.
  await press(pic(0)); await until(() => desk.evaluate(() => !!document.querySelector('.pane:not([hidden]) figure.picture.chosen')), 'one press selects it'); await rest(500); assert.equal(await seen(), 'desk edge', 'and opens nothing'); assert.equal(await tabs(), 'Tabbed*');
  // Two rapid ones: a viewer, a window of its own, small, with its tab by the item’s name. Nothing in the main window lies over the page.
  await twice(pic(0)); await until(async () => (await cards()) === 1 && (await tabs()) === 'Tabbed*,Quay*', 'a viewer, and its tab');
  let [a] = await viewers(); const m = await main(); assert.ok(a.w <= m.width * .7 + 1 && a.h <= m.height * .7 + 1 && a.w >= 300, `small: ${JSON.stringify(a)} in ${JSON.stringify(m)}`); assert.equal(await desk.locator('.flyout').count(), 0, 'nothing in the page');
  assert.equal(await a.page.locator('.flyhead h2').innerText(), 'Quay'); for (const name of ['Fill the window', 'Close', 'Open as a page']) assert.equal(await a.page.locator(`.flyhead [aria-label="${name}"]`).count(), 1, name);
  assert.equal(await a.page.locator('[aria-label="Dock"], [aria-label="Pop out"]').count(), 0, 'one kind of viewer: no Dock, no Pop out');
  assert.equal(await a.page.evaluate(() => document.hasFocus() && !!document.activeElement.closest('.flyout')), true, 'the keys are its own from the first');
  assert.equal(await desk.locator('.pane:not([hidden]) figure .note').count(), 0, 'no stray note');
  // Again, on another item and on the same one: another viewer each time, a little off, and the first as it was.
  // (One press first, which also gives the main window the keys again: on this X server the second of two rapid presses on a window that has not the keys is lost now and then.)
  for (let i = 0; i < 3 && !(await desk.evaluate(() => document.querySelectorAll('.pane:not([hidden]) figure.picture')[1].classList.contains('chosen'))); i++) { await press(pic(1)); await rest(500); } await rest(600); assert.equal(await cards(), 1);
  await twice(pic(1)); await until(async () => (await cards()) === 2 && (await tabs()) === 'Tabbed*,Quay*,Jetty*', 'a second viewer'); await rest(400); assert.equal(await desk.locator('.pane:not([hidden]) figure .note').count(), 0, 'two rapid presses on what is selected leave no note');
  // (Asked as its "Open" asks: the first viewer lies over where its picture is pressed.)
  { const ids = await desk.locator('.pane:not([hidden]) figure.picture').evaluateAll((all) => all.map((f) => f.dataset.thing)), [x, y] = await app.spot('desk', pic(0)); await app.side((s, [ids, page, x, y]) => s.view(ids[0], { page, run: ids, at: { left: x - 40, right: x + 40, top: y - 40, bottom: y + 40 }, of: { w: 1238, h: 810 } }), [ids, page, x, y]); }
  await until(async () => (await cards()) === 3 && (await tabs()) === 'Tabbed*,Quay*,Jetty*,Quay*', 'a third, of the same item as the first');
  let all = await viewers(); assert.equal(all.length, 3); assert.ok(Math.abs(all[0].x - a.x) <= 1 && Math.abs(all[0].y - a.y) <= 1, 'the first is where it was');
  for (const [i, x] of all.entries()) for (const y of all.slice(i + 1)) assert.ok(Math.abs(x.x - y.x) >= 18 || Math.abs(x.y - y.y) >= 18, `none hides another: ${JSON.stringify(all.map((v) => [v.x, v.y]))}`);
  assert.equal(await tab.evaluateAll((els) => els.every((el) => el.classList.contains('many') && el.getBoundingClientRect().width <= 126)), true, 'several: their tabs are small');
  if (process.env.SHOTS) { await rest(500); on.shot(`${process.env.SHOTS}/app-three-viewers.png`); }
  // A tab pressed puts its viewer away; pressed again it is back where and as it was. The others stay.
  await press(tab.nth(1).locator('.ink')); await until(async () => (await tabs()) === 'Tabbed*,Quay*,Jetty,Quay*' && (await cards()) === 2, 'put away by its tab');
  if (process.env.SHOTS) { await rest(400); on.shot(`${process.env.SHOTS}/app-one-put-away.png`); }
  await press(tab.nth(1).locator('.ink')); await until(async () => (await tabs()) === 'Tabbed*,Quay*,Jetty*,Quay*' && (await cards()) === 3, 'shown again by its tab');
  { const now = await viewers(); assert.deepEqual([now[1].x, now[1].y, now[1].w, now[1].h], [all[1].x, all[1].y, all[1].w, all[1].h], 'where and as large as it was'); }
  // Another item in one: its tab says which.
  await all[2].page.locator('.flystep[data-by="1"]').click(); await until(async () => (await tabs()) === 'Tabbed*,Quay*,Jetty*,Jetty*', 'the tab names the item shown');
  // Its tab’s × ends that one only.
  await press(tab.nth(2).locator('.tabshut')); await until(async () => (await tabs()) === 'Tabbed*,Quay*,Jetty*' && (await cards()) === 2, 'ended by its tab’s ×');
  // Moved by its head it leaves the main window’s bounds: it is a window of its own.
  { const [v] = await viewers(), b = await main(), [x, y] = await inView(v, '.flyname'), dx = b.x + b.width - 440 - v.x, dy = b.y + b.height - 390 - v.y;
    await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x + 8, y + 8, 4); await on.point(x + dx, y + dy, 12); on.hand('mouseup', 1); await rest(400);
    const [w] = await viewers(); assert.ok(w.x + w.w > b.x + b.width + 20 && w.y + w.h > b.y + b.height + 10, `outside the main window: ${JSON.stringify([w.x, w.y, w.w, w.h])}, the window ${JSON.stringify(b)}`); assert.equal(await cards(), 2);
    if (process.env.SHOTS) { await rest(300); on.shot(`${process.env.SHOTS}/app-viewer-outside-the-window.png`); } }
  // Fill the window: as large as the main window, over it; Back to small: where and as it was.
  { const [v] = await viewers(), b = await main(); await on.point(...await inView(v, '.flyhead [aria-label="Fill the window"]'), 4); on.hand('click', 1);
    await until(async () => { const [w] = await viewers(); return w.fills && Math.abs(w.x - b.x) <= 2 && Math.abs(w.y - b.y) <= 2 && Math.abs(w.w - b.width) <= 2 && Math.abs(w.h - b.height) <= 2; }, 'it fills the main window');
    await rest(250); await on.point(...await inView(v, '.flyhead [aria-label="Back to small"]'), 4); on.hand('click', 1);
    await until(async () => { const [w] = await viewers(); return !w.fills && Math.abs(w.x - v.x) <= 2 && Math.abs(w.y - v.y) <= 2 && Math.abs(w.w - v.w) <= 2 && Math.abs(w.h - v.h) <= 2; }, 'back to small, where it was'); }
  // In a viewer the presses are as on a page: one selects, a later one on a spot notes there, with its mark.
  { const [, v] = await viewers(), at = await inView(v, '.flystage figure img'); await on.point(...at, 4); on.hand('click', 1); await until(() => v.page.evaluate(() => !!document.querySelector('.flystage figure.chosen')), 'selected in the viewer'); await rest(500);
    assert.equal(await v.page.locator('.flystage .note').count(), 0, 'one press writes nothing'); await on.point(at[0] - 40, at[1] - 20, 4); on.hand('click', 1);
    await until(() => v.page.evaluate(() => !!document.activeElement?.closest('.flystage .note')), 'a later press on a spot begins a note there'); on.hand('type', 'On the jetty'); await rest(200);
    if (process.env.SHOTS) { await rest(300); on.shot(`${process.env.SHOTS}/app-note-on-a-spot-in-a-viewer.png`); }
    on.hand('key', 'Escape'); await until(() => v.page.evaluate(() => !!document.querySelector('.flystage .note .spot') && !document.activeElement?.closest('.note')), 'its mark stays'); assert.equal(await cards(), 2, 'Escape ended the writing, not the viewer');
    await until(() => desk.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) figure .note')].some((n) => n.textContent.includes('On the jetty'))), 'and it is on the picture in the page too'); }
  // Escape closes the viewer that has the keys, only.
  { const [, v] = await viewers(); await on.point(...await inView(v, '.flyname'), 4); on.hand('click', 1); await rest(250); on.hand('key', 'Escape'); await until(async () => (await cards()) === 1 && (await tabs()) === 'Tabbed*,Quay*', 'Escape closed the one that had the keys'); }
  // The tab of the outline it was opened from closed: the viewer stays.
  await app.side((s) => s.desk('wall')); await until(async () => (await tabs()) === 'Tabbed*,Quay*' && (await panel()) === 'wall', 'the Library beside it, in its panel');
  await press(desk.locator('.tabstop:not(.viewtab)').first().locator('.tabshut')); await until(async () => (await tabs()) === 'Quay*' && (await panel()) === 'wall', 'the outline’s tab is closed, and the window stays for the panel'); await rest(300); assert.equal(await cards(), 1, 'its viewer stays open');
  // In the Library too: two rapid presses, another viewer.
  // The panel is at the right, where the viewer that is still open may lie: that one is moved off it first.
  await app.side((s) => { for (const c of s.cards.values()) if (c.part.viewer) c.w.shell.place({ x: 130, y: 330, w: 520, h: 420 }); }); await rest(400);
  { const pic = desk.locator('.slot .wall figure.picture').first(); await pic.scrollIntoViewIfNeeded(); await rest(300); await twice(pic); } await until(async () => (await cards()) === 2, 'a viewer from the Library');
  // Its own Close ends it.
  for (const v of await viewers()) { await on.point(...await inView(v, '.flyhead [aria-label="Close"]'), 4); on.hand('click', 1); await rest(200); }
  await until(async () => (await cards()) === 0 && (await tabs()) === '' && (await panel()) === 'wall', 'closed, and their tabs with them');
  await bare(); await away();
});

test('a film goes on in its viewer from its moment and stands still on its page; of two viewers on two films one plays at a time', async (t) => {
  t.after(bare);
  await away();
  let page; for (const name of ['Viewed', 'Other']) { const at = join(on.dir, `${name}.webm`); writeFileSync(at, Buffer.from(await recorded(words, { secs: 5, wide: 320, tall: 180 }), 'base64')); ({ page } = await ask({ do: 'put', to: 'Seen', file: at, title: name })); }
  await app.side((s, to) => s.desk(to), page);
  await until(async () => (await seen()) === 'desk edge', 'the main window');
  const desk = await app.part('desk'), fig = desk.locator('.pane:not([hidden]) figure.film'), cards = async () => (await seen()).split(' ').filter((x) => x === 'card').length;
  const plays = (w) => w.evaluate(() => { const v = document.querySelector('.screen video'); return v && !v.paused ? v.currentTime : -1; });
  await on.point(...await app.spot('desk', fig.first()), 4); on.hand('click', 1); await until(async () => (await plays(desk)) > .4, 'it plays on its page', 9000);
  // Its buttons are with it; "Open" is the viewer: the film goes on there from its moment, and on the page it stands still.
  await on.point(...await app.spot('desk', fig.first()), 2); await on.point(...await app.spot('desk', desk.locator('.pane:not([hidden]) .itemacts [aria-label="Open"]')), 4); on.hand('click', 1);
  await until(async () => (await cards()) === 1, 'a viewer for the film'); const [a] = await viewers();
  await until(async () => (await plays(a.page)) > .4, 'the film goes on in the viewer, from its moment', 9000); assert.equal(await plays(desk), -1, 'and stands still on its page: one film is heard');
  // A second viewer, on the other film, played: the first stands still.
  { const id = await fig.nth(1).getAttribute('data-thing'); await app.side((s, [id, page]) => s.view(id, { page, at: null }), [id, page]); } await until(async () => (await cards()) === 2, 'a second viewer');
  const b = (await viewers())[1]; if ((await plays(b.page)) < 0) { await on.point(...await inView(b, '.flystage figure'), 4); on.hand('click', 1); }
  await until(async () => (await plays(b.page)) >= 0, 'the second plays', 9000); await until(async () => (await plays(a.page)) < 0, 'the first stands still: one at a time'); assert.equal(await plays(desk), -1);
  // And the first played again stills the second.
  // (A moment first: the same place in two windows, pressed at once, is taken for two rapid presses.)
  await rest(700);
  await on.point(...await inView(a, '.flystage figure'), 4); on.hand('click', 1); await until(async () => (await plays(a.page)) >= 0 && (await plays(b.page)) < 0, 'played again, the other stands still', 9000);
  await bare(); await away();
});
test('in an outline that floats, too: one press selects an item, Enter is a line right under it, Space a viewer, Escape lets it go and does not close the window', async (t) => {
  t.after(bare);
  await away();
  let page; for (const [name, c] of [['Pier', '#3a8f9b'], ['Groyne', '#9b3a6f']]) { const at = join(on.dir, `${name}.png`); writeFileSync(at, Buffer.from(await png(c), 'base64')); ({ page } = await ask({ do: 'put', to: 'Afloat', file: at, title: name })); }
  await ask({ do: 'open', at: page, as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'the outline floats');
  const card = await app.part('card'), pic = card.locator('figure.picture img').first(), chosen = () => card.evaluate(() => !!document.querySelector('figure.picture.chosen')), cards = async () => (await seen()).split(' ').filter((x) => x === 'card').length;
  const press = async () => { for (let i = 0; i < 3 && !(await chosen()); i++) { await on.point(...await app.spot('card', pic), 4); on.hand('click', 1); await rest(500); } await until(chosen, 'one press selects it'); };
  await pic.waitFor(); await press(); assert.equal(await cards(), 1, 'and opens nothing');
  // Escape lets it go; the window stays.
  on.hand('key', 'Escape'); await until(async () => !(await chosen()), 'Escape lets it go'); await rest(300); assert.equal(await seen(), 'card edge', 'and the window is still there');
  // Enter: a line right under the item, the pencil in it.
  await press(); on.hand('key', 'Return'); await until(() => card.evaluate(() => !!document.activeElement?.isContentEditable), 'the pencil is in a line'); on.hand('type', '--delay', 20, 'under the pier');
  await until(async () => { const { lines } = await ask({ do: 'read', at: page }), k = lines.findIndex((l) => l.text === 'under the pier'); return k > 0 && (lines[k].depth ?? 0) === (lines[k - 1].depth ?? 0) + 1 && lines[k - 1].things?.[0]?.title === 'Pier'; }, 'the line is set in under the item');
  // Space: a viewer for it, another window.
  on.hand('key', 'Escape'); await rest(200); await press(); on.hand('key', 'space'); await until(async () => (await cards()) === 2, 'Space opens a viewer');
  await bare(); await away();
});
test('a window is pulled larger at any corner, the top ones too, and moved by the bar between them', async () => {
  await away();
  const bounds = async (as) => { const w = (await app.windows()).find((x) => x.as === as); return [w.x, w.y, w.width, w.height]; }, near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 5);
  const pull = async (x, y, dx, dy) => { await on.point(x, y, 4); await rest(120); on.hand('mousedown', 1); await on.point(x + dx / 2, y + dy / 2, 4); await on.point(x + dx, y + dy, 6); on.hand('mouseup', 1); await rest(400); };
  // What floats.
  await ask({ do: 'open', at: 'Gears', as: 'card' });
  await until(async () => (await seen()) === 'card edge', 'a card'); await rest(400);
  const a = await bounds('card');
  await pull(a[0] + 3, a[1] + 3, -40, -30);
  const b = await bounds('card'); assert.ok(near(b, [a[0] - 40, a[1] - 30, a[2] + 40, a[3] + 30]), `by its top left corner: ${a} to ${b}`);
  await pull(b[0] + b[2] - 3, b[1] + 3, 30, -20);
  const c = await bounds('card'); assert.ok(near(c, [b[0], b[1] - 20, b[2] + 30, b[3] + 20]), `by its top right corner: ${b} to ${c}`);
  await pull(c[0] + c[2] - 3, c[1] + c[3] - 3, -20, -30);
  const d = await bounds('card'); assert.ok(near(d, [c[0], c[1], c[2] - 20, c[3] - 30]), `by its bottom right corner: ${c} to ${d}`);
  await pull(d[0] + d[2] / 2, d[1] + 15, 60, 40);
  const e = await bounds('card'); assert.ok(near(e, [d[0] + 60, d[1] + 40, d[2], d[3]]), `moved by its bar, as large as it was: ${d} to ${e}`);
  assert.equal(await (await app.part('card')).evaluate(() => [...document.querySelectorAll('.side')].filter((s) => s.offsetWidth && getComputedStyle(s, '::after').content !== 'none').length), 0, 'and nothing is drawn where it is pulled');
  await bare();
  // The main window.
  await app.side((s) => s.desk('wall')); await until(async () => (await seen()) === 'desk edge', 'the main window'); await rest(500);
  const m = await bounds('desk');
  await pull(m[0] + 3, m[1] + 3, 30, 24);
  const n = await bounds('desk'); assert.ok(near(n, [m[0] + 30, m[1] + 24, m[2] - 30, m[3] - 24]), `by its top left corner: ${m} to ${n}`);
  await pull(n[0] + n[2] - 3, n[1] + 3, -30, 20);
  const o = await bounds('desk'); assert.ok(near(o, [n[0], n[1] + 20, n[2] - 30, n[3] - 20]), `by its top right corner: ${n} to ${o}`);
  await pull(o[0] + o[2] / 2, o[1] + 3, 0, -20);
  const p = await bounds('desk'); assert.ok(near(p, [o[0], o[1] - 20, o[2], o[3] + 20]), `by its top side: ${o} to ${p}`);
  await bare(); await until(async () => (await seen()) === 'edge', 'put away');
});

test('“Keep a copy of this page?” is asked in the window that is in sight, without taking the keys, and in none when only the names are', async () => {
  const asks = async () => (await Promise.all(app.app.windows().map(async (w) => [/as=(\w+)/.exec(w.url())?.[1] ?? '', await w.evaluate(() => document.querySelectorAll('.askkeep').length).catch(() => 0)]))).filter(([, n]) => n).map(([as]) => as);
  await bare(); await away();
  // Only the names at the edge: nothing is asked, and nothing is fetched.
  await ask({ do: 'put', to: 'Gears', id: 'keep-0', quote: 'A wheel is kept turning', from: { url: 'https://essays.example/keeping', title: 'On keeping' } });
  await rest(1200);
  assert.deepEqual(await asks(), []);
  // With the main window open on that page, it is asked there, once, beside the item; the keys stay where they were.
  await ask({ do: 'open', at: 'Gears', as: 'desk' });
  await until(async () => (await seen()).includes('desk') && (await tabs()) === 'Gears*', 'the main window');
  const desk = await app.part('desk'), had = keys();
  await ask({ do: 'put', to: 'Gears', id: 'keep-1', quote: 'and what turns it is not seen', from: { url: 'https://essays.example/turning', title: 'On turning' } });
  await until(async () => (await asks()).join() === 'desk', 'asked in the main window, and only there');
  assert.match(await desk.locator('.askkeep').innerText(), /Keep a copy of this page\?[\s\S]*On turning[\s\S]*essays\.example/);
  assert.equal(await desk.locator('.askkeep').getAttribute('data-at'), 'item');
  assert.deepEqual([keys(), await desk.evaluate(() => !!document.activeElement?.closest('.askkeep'))], [had, false]);
  await desk.locator('.askkeep button', { hasText: 'Not now' }).click();
  await until(async () => !(await asks()).length, 'put away');
  await bare();
  await until(async () => (await seen()) === 'edge', 'the desk is put away');
});

test('an outline has one tab: asked for again by a name inside another outline it is that tab; and its words are the same in every window at once', async (t) => {
  t.after(bare);
  await bare(); await away();
  const { page: alpha } = await ask({ do: 'put', to: 'Alpha', md: '- one\n- two\n- see [[Beta]]' }), { page: beta } = await ask({ do: 'put', to: 'Beta', md: '- b one\n- to [[Alpha]]' });
  await app.side((s, to) => s.desk(to), alpha); const desk = await app.part('desk'); await until(async () => (await tabs()) === 'Alpha*', 'Alpha has a tab');
  await app.side((s, to) => s.desk(to), beta); await until(async () => (await tabs()) === 'Alpha,Beta*', 'and Beta');
  // The name of Alpha, in Beta, pressed: Alpha's own tab comes to the front. No second tab of it.
  const link = desk.locator('.pane:not([hidden]) a.place', { hasText: 'Alpha' }).first(); await link.waitFor();
  await on.point(...await app.spot('desk', link), 4); on.hand('click', 1);
  await until(async () => (await tabs()) === 'Alpha*,Beta', 'the name leads to the tab there is');
  // Asked for by the edge once more: the same.
  await app.side((s, to) => s.desk(to), alpha); await rest(300); assert.equal(await tabs(), 'Alpha*,Beta');
  // The same outline floats beside it: what is typed in the one stands in the other at once (not when one stops typing).
  await ask({ do: 'open', at: alpha, as: 'card' }); await until(async () => (await seen()).includes('card'), 'it floats too');
  const card = await app.part('card'); await card.locator('.paper [data-line]').filter({ hasText: 'two' }).first().waitFor();
  const two = card.locator('.paper [data-line]').filter({ hasText: 'two' }).first();
  await on.point(...await app.spot('card', two), 4); on.hand('click', 1); await until(() => card.evaluate(() => !!document.activeElement?.isContentEditable), 'the pencil is in the floating window'); on.hand('key', 'End');
  on.hand('type', '--delay', 15, ' and three'); const t0 = Date.now();
  await until(() => desk.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .paper [data-line]')].some((x) => x.textContent === 'two and three')), 'the tab has the words typed in the floating window', 1200);
  // It used to wait until one had stopped typing for a quarter of a second (two seconds at most).
  const ms = Date.now() - t0; assert.ok(ms < 220, `at once after the last key: ${ms} ms`);
  assert.deepEqual(await card.evaluate(() => [...document.querySelectorAll('.paper [data-line]')].map((x) => x.textContent).filter(Boolean)), await desk.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .paper [data-line]')].map((x) => x.textContent).filter(Boolean)));
  await bare(); await away();
});

test('⌘⇧B / Ctrl⇧B takes the paper away and brings it back in a floating window and in the page at the edge, as in the main window; Ctrl/⌘F finds there', async (t) => {
  t.after(async () => { await app.own({ solid: 1 }); await bare(); });
  await bare(); await away(); await app.own({ solid: 1 });
  const mem = () => app.side(() => window.outlineMemory.own.solid);
  await ask({ do: 'open', at: gears, as: 'card' }); await until(async () => (await seen()).includes('card'), 'an outline floats');
  const card = await app.part('card'), line = card.locator('.paper [data-line]').filter({ hasText: 'big wheel' }).first(); await line.waitFor();
  await on.point(...await app.spot('card', line), 4); on.hand('click', 1); await rest(200);
  on.hand('key', 'ctrl+shift+b'); await until(async () => (await mem()) < 1, 'the paper is taken away from the floating window');
  on.hand('key', 'ctrl+shift+b'); await until(async () => (await mem()) === 1, 'and brought back');
  // Find, there.
  on.hand('key', 'ctrl+f'); await until(() => card.evaluate(() => !!document.activeElement?.closest('.findbar')), 'the find bar has the keys in the floating window');
  on.hand('type', '--delay', 15, 'wheel'); await until(() => card.evaluate(() => /^1 of \d+$/.test(document.querySelector('.findn')?.textContent ?? '')), 'both wheels are found');
  on.hand('key', 'Escape'); await until(() => card.evaluate(() => document.querySelector('.findbar')?.hidden !== false && !!document.activeElement?.isContentEditable), 'Escape gives the pencil back'); assert.ok((await seen()).includes('card'), 'and does not close the window');
  await bare(); await away();
  // The page at the edge.
  await app.side((s, to) => s.sheet(to), gears); await until(async () => (await seen()).includes('sheet'), 'the page is at the edge');
  const sheet = await app.part('sheet'), there = sheet.locator('.paper [data-line]').filter({ hasText: 'big wheel' }).first(); await there.waitFor();
  await on.point(...await app.spot('sheet', there), 4); on.hand('click', 1); await rest(200);
  on.hand('key', 'ctrl+shift+b'); await until(async () => (await mem()) < 1, 'the paper is taken away from the page at the edge');
  on.hand('key', 'ctrl+shift+b'); await until(async () => (await mem()) === 1, 'and brought back');
  on.hand('key', 'ctrl+f'); await until(() => sheet.evaluate(() => !!document.activeElement?.closest('.findbar')), 'the find bar has the keys in the page at the edge');
  on.hand('type', '--delay', 15, 'teeth'); await until(() => sheet.evaluate(() => /^1 of \d+$/.test(document.querySelector('.findn')?.textContent ?? '')), 'found there');
  on.hand('key', 'Escape'); await rest(200);
  // It floats clear of the names: a gap between them, and its own corners round.
  const wins = await app.windows(), at = (as) => wins.find((w) => w.as === as);
  const e = at('edge'), sh = at('sheet');
  { const gap = e.x >= sh.x + sh.width ? e.x - (sh.x + sh.width) : sh.x - (e.x + e.width); assert.ok(gap >= 0 && gap <= 16, `the page stands beside the names, not behind them: ${gap}px between their windows`); }
  assert.equal(await sheet.evaluate(() => getComputedStyle(document.body).getPropertyValue('--edge').trim()), '0px', 'no room is left in it for the names');
  await away();
});

test('its sign in the bar leads to all of it, also when the names are put away', async () => {
  // What stands in its menu is given to the system: here it is heard on the way, since this screen has no bar.
  const { app: whole } = app, menu = () => whole.evaluate(() => globalThis.bar?.menu.items.filter((i) => i.type !== 'separator').map((i) => `${i.type === 'checkbox' ? (i.checked ? '+ ' : '- ') : ''}${i.label}`)), press = (label) => whole.evaluate((_, l) => { globalThis.bar.menu.items.find((i) => i.label === l).click(); }, label), icon = () => whole.evaluate(() => { globalThis.bar.icon.emit('click'); });
  await app.own({ icon: false }); await rest(500);
  await whole.evaluate(({ Tray }) => { const was = Tray.prototype.setContextMenu; Tray.prototype.setContextMenu = function (m) { globalThis.bar = { icon: this, menu: m, says: globalThis.bar?.says }; return was.call(this, m); }; const tip = Tray.prototype.setToolTip; Tray.prototype.setToolTip = function (t) { globalThis.bar = { ...globalThis.bar, says: t }; return tip.call(this, t); }; });
  await app.own({ icon: true });
  await until(async () => (await menu())?.length, 'the menu'); assert.deepEqual((await menu()).filter((x) => !/^(Films|Wheels|Notes)/.test(x)).slice(0, 3), ['Open Outline', 'Library', 'Library by date', 'Gears'].slice(0, 3), 'no day of its own in it'); assert.ok(!(await menu()).includes('Today')); { const m = await menu(), at = m.findIndex((x) => x.startsWith('Saved for later')); assert.ok(at > m.indexOf('Library by date') && at < m.indexOf('New outline'), '“Saved for later” is in it, before the outlines'); } assert.deepEqual((await menu()).slice(-5), ['New outline', 'Keep what was copied', 'Keep a part of the screen', '+ Show the strip', 'Quit Outline']);
  await press('Gears'); await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('In the mill'), 'its page');
  await icon(); await until(async () => (await seen()) === 'edge', 'pressed, the sign puts it away'); await icon(); await until(async () => (await seen()) === 'edge sheet', 'and brings it');
  assert.ok((await shown('sheet')).includes('In the mill'), 'as it was'); await rest(700); await icon(); await until(async () => (await seen()) === 'edge', 'away again');
  await press('Show the strip'); await until(async () => (await seen()) === '', 'nothing is seen'); await until(async () => (await menu()).includes('- Show the strip'), 'the menu says so');
  await icon(); await until(async () => (await seen()) === 'sheet', 'the page without the names'); await rest(700); await icon(); await until(async () => (await seen()) === '', 'and away');
  // By date: the Library, in the main window, grouped by the day; and the date at the edge does the same. Nothing is written for it.
  const lines = async () => (await ask({ do: 'read', at: 'today' }).catch(() => ({ lines: [] }))).lines.length, had = await lines();
  await press('Show the strip'); await until(async () => /\bedge\b/.test(await seen()), 'the names again');
  await press('Library by date'); await until(async () => (await seen()) === 'desk edge' && (await panel()) === 'wall', 'the Library, in its panel');
  const desk = await app.part('desk'); await desk.locator('.sorts button.on[data-by="time"]').waitFor(); assert.equal(await desk.locator('.slothead h2').innerText(), 'Library');
  await desk.locator('.sorts button[data-by="kind"]').click(); await desk.locator('.sorts button.on[data-by="kind"]').waitFor();
  await on.point(...await app.spot('edge', app.edge.locator('.tab.today')), 4); on.hand('click', 1); await desk.locator('.sorts button.on[data-by="time"]').waitFor();
  assert.equal(await panel(), 'wall', 'the same panel'); assert.doesNotMatch(await tabs(), /\d{4}-\d\d-\d\d|Saved for later/, 'and no page of a day'); assert.deepEqual((await app.edge.locator('.tab').evaluateAll((all) => all.map((t) => `${t.textContent} ${t.getAttribute('aria-label') ?? ''}`))).filter((x) => /\d{4}-\d\d-\d\d/.test(x)), [], 'nor a date as a name at the edge'); assert.deepEqual((await app.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle()))).filter((x) => /\d{4}-\d\d-\d\d/.test(x)), [], 'nor is any window called by a day'); assert.equal(await lines(), had);
  assert.ok((await desk.locator('.wall .libpart .librow').allInnerTexts()).some((x) => /^(Created|Edited)\s+Gears$/.test(x)), 'a day says which outlines were worked on');
  await bare(); await away(); await press('Show the strip'); await until(async () => (await seen()) === '', 'put away again');
  // Something came that nobody has looked at: it says where.
  await ask({ do: 'put', to: gears, text: 'It came while one was away' }); await until(async () => (await menu()).some((x) => /^Gears {2}\(\d+ new\)$/.test(x)), 'it is new there'); assert.match(await whole.evaluate(() => globalThis.bar.says), /something new in .*Gears/);
  await press('- Show the strip'.slice(2)); await until(async () => /\bedge\b/.test(await seen()), 'the names again');
  await app.side((s, to) => s.sheet(to), gears); await until(async () => (await menu()).includes('Gears'), 'looked at, it is not new any more'); await away();
});

test('closed, it is started by whoever wants a page shown, and shows it', async () => {
  const card = JSON.parse(readFileSync(join(on.dir, 'wire', 'outline.json'), 'utf8'));
  assert.ok(existsSync(card.start[0]) && existsSync(join(card.start[1], 'package.json')), `it can be started: ${card.start}`);
  await app.stop();
  await until(() => !player.here().includes('outline'), 'it has gone from the wire');
  assert.deepEqual(await player.send('outline', { do: 'open', at: 'Gears' }, false), { waiting: true });
  assert.deepEqual(await player.send('outline', { do: 'put', to: 'Gears', text: 'while it was closed' }, false), { waiting: true });
  app = await start();
  await until(async () => (await seen()) === 'edge sheet' && (await shown('sheet')).includes('while it was closed'), 'the page that was asked for', 15_000);
});

test('an extension that is let in has a line of its own to it, and has it opened when it is closed', async () => {
  // Let in where the settings are, as a person would; and started as a browser starts it: with nothing but who asks.
  const id = 'abcdefghijklmnopabcdefghijklmnop', chrome = join(on.dir, '.config', 'google-chrome'), ways = { HOME: on.dir, PATH: process.env.PATH, DISPLAY: on.env.DISPLAY, ELECTRON_DISABLE_SANDBOX: '1' };
  mkdirSync(chrome, { recursive: true });
  assert.deepEqual((await app.edge.evaluate((x) => fetch('/api/extensions', { method: 'POST', body: JSON.stringify({ id: x, on: true }) }).then((r) => r.json()), id)).browsers, ['Google Chrome']);
  const { path, allowed_origins: [origin] } = JSON.parse(readFileSync(join(chrome, 'NativeMessagingHosts', `${HOST}.json`), 'utf8'));
  let t = Date.now(), n = 0;
  const its = spawn(path, [origin], { env: ways, cwd: '/', stdio: ['pipe', 'pipe', 'inherit'] }), heard = [], says = async (m) => { its.stdin.write(framed({ ...m, n: ++n })); const k = n; return until(() => heard.find((r) => r.n === k), `an answer to ${m.do}`, 15_000); };
  void (async () => { for await (const m of messages(its.stdout)) heard.push(m); })();
  await says({ name: 'Clip' }); const first = Date.now() - t; t = Date.now();
  const r = await says({ do: 'put', to: 'Gears', text: 'from an extension' });
  console.log(`  it is there after ${first} ms, and each answer after ${Date.now() - t}`);
  assert.equal(r.page, gears); assert.ok((await kept(gears)).some((l) => l.endsWith('from an extension')));
  // The settings know it has connected, and the program the browser started had nothing to complain of.
  const allowed = await app.edge.evaluate(() => fetch('/api/extensions').then((r) => r.json()));
  assert.deepEqual([allowed.all, allowed.failed, allowed.said], [[{ id, name: 'Clip' }], '', '']);
  await app.stop();
  await until(() => !player.here().includes('outline'), 'it has gone from the wire');
  assert.ok((await says({ do: 'places' })).places.some((p) => p.at === gears && p.heads.length === 2), 'it knows still what there is to choose from');
  assert.equal((await says({ do: 'open', at: gears })).waiting, true);
  await until(async () => (await player.call('outline')), 'it was opened', 15_000);
  let sight; const off = player.follow('outline', 'open', (v) => { sight = v; });
  await until(() => sight?.at.some((p) => p.at === gears), 'the page it asked for', 15_000); off();
  const window = String(spawnSync('xdotool', ['search', '--onlyvisible', '--name', '^Outline$'], { env: on.env }).stdout).trim().split('\n')[0], pid = Number(spawnSync('xdotool', ['getwindowpid', window], { env: on.env }).stdout);
  its.stdin.end(); assert.ok(pid > 1); process.kill(pid);
  await until(() => !player.here().includes('outline'), 'it is closed again');
  app = await start(); await until(() => player.call('outline'), 'it is open');
});

test('it asked the network for nothing', async () => {
  await app.stop();
  const said = readFileSync(log(), 'utf8'), asked = [...said.matchAll(/"(?:url|host)":"(?!outline:|data:|blob:|devtools:|chrome)([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(asked)], []);
  assert.deepEqual(readdirSync(join(on.dir, 'wire')).filter((f) => f.startsWith('outline.jsonl')), [], 'and left nothing lying');
});
