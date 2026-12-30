// What each picture shows, in the order they stand in README.md. take.mjs takes those in a browser, screen.mjs those of the
// app, and film.mjs films it.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const APP = {
  edge: ['At the edge', 'The app is a few names at the side of the screen, over whatever one is in.'],
  peek: ['What a name leads to', 'Rest on one, and it is there. Go on, and nothing was opened.'],
  sheet: ['The page, out', 'Press it, and write. The other app stays where it is, and gets the keys back as soon as one is in it again.'],
  carried: ['Words from another app', 'Carried to a name, they are shown its headings: each is a place to let go.'],
  kept: ['Where they landed', 'At the end of what was under that heading, as one more point of it. The other app is still as it was.'],
  sent: ['Sent from the browser', 'An extension puts it where it was told to. For a moment it is seen beside the name of that page.'],
  waits: ['What nobody has looked at yet', 'A name keeps its mark until someone opens the page. Rested on, it shows what is new there, and where.'],
  float: ['Left out', 'A picture, some lines or a whole outline stays over the other apps, and is written on there.'],
  clear: ['No paper', 'Each word on its own colour, and the rest is what is behind.'],
  faint: ['While one works in the other app', 'The page goes back to the side by itself. It can also stay, and grow faint, until the pointer is over it.'],
  bar: ['Its sign in the bar', 'It leads to all of it, also when one wants no names at the side. A dot at it says that something new has come.'],
  desk: ['The desk', 'All of it at once, with one page beside another.'],
  focus: ['The Focus look', 'Focus Aid’s colours drifting behind the words, its slanted tabs over the page.'],
};
export const PAGE = {
  today: ['A day', 'One writes, and numbers work themselves out. The picture has notes on it, at the wheels they are about.'],
  days: ['The days before', 'Over the page there is a thread for every day, in the colours of the outlines one wrote in. At a day’s foot stands what was written elsewhere on it.'],
  outline: ['Outlines in an outline', 'Each is one line, and opens in its place. It is the same outline as on its own page.'],
  reading: ['Reading', 'A page from the web beside one’s own. What one writes on it stands between its lines, at the words it is about.'],
  turtle: ['The turtle', 'It goes where it is told and draws its way. Any number can be taken hold of and pulled, and the drawing follows.'],
  names: ['A name leads somewhere', 'Two brackets, or a # sign, and a few letters. What is chosen is a link, both ways.'],
  words: ['On words', 'Select some, and what can be done with them stands over them.'],
  find: ['Find', 'Everything by its words, its colour, its kind, its time; and everything that can be done.'],
  wall: ['Everything kept', 'What was collected, on shelves: by outline, source, time or kind.'],
  margin: ['What the hub says to it', 'One writes a line, and beside it stands which part of a document in the CS Learning hub is about the same thing.'],
  hub: ['A document of the hub’s', 'Read where it is, at the part that was named. What one writes on it stands between its lines.'],
  before: ['As it was before', 'The clock pulls a page back to any moment it has had.'],
  looks: ['How it looks', 'Themes, typefaces, colours to stand one’s words on. Pass over one, and the page is that.'],
  where: ['Where it is kept', 'A folder. Put in iCloud Drive or another cloud’s, it is on one’s other computers and phone too.'],
  can: ['What it can do', 'All of it, each with its keys.'],
  bare: ['No paper, over a picture', 'Each word on its own colour.'],
  night: ['Night', ''],
  phone: ['With a finger', 'The same page on a small screen that is touched: what else comes under a pointer is there all the time, and what one presses is larger than it looks.'],
};

/** Those that were asked for, or all. */
export function wanted(all) {
  const names = Object.keys(all), asked = process.argv.slice(2);
  for (const n of asked) if (!names.includes(n)) { console.error(`There is no picture called ${n}. There are: ${names.join(', ')}`); process.exit(1); }
  return asked.length ? asked : names;
}
export function gallery() {
  const here = import.meta.dirname, there = new Set(readdirSync(here)), say = (all) => Object.entries(all).filter(([n]) => there.has(`${n}.png`)).map(([n, [title, words]]) => `### ${title}\n\n${words ? `${words}\n\n` : ''}![${title}](${n}.png)\n`).join('\n');
  writeFileSync(join(here, 'README.md'), `# Outline, in pictures

With a made-up week in it. In the folder \`outline\`, \`npm run screenshots\` takes those of the page, in a browser, and \`npm run screenshots:app\` those of the app, on a Linux computer. \`npm run screenshots -- today night\` takes only those again. \`npm run screenshots:film\` films it.

## At work

The app beside another one: a name rested on, a number pulled, a line written, words carried in, a film that plays by itself, a drawing changed.

![Outline at work beside another app](action.gif)

## The app, over another one

${say(APP)}
## The page

It is the same in the app and in a browser.

${say(PAGE)}`);
}
