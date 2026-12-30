// The outline that shows how it works: one like any other, made when it is asked for. Everything it tells of can be tried
// in it, where it is told.
import { keyed } from './does.ts';
import { MAC } from './draw.ts';
import { shell } from './shell.ts';

const K = { own: keyed('Mod-Shift-Enter'), back: keyed('Mod-Alt-r'), undo: keyed('Mod-z'), find: keyed('Mod-k'), out: keyed('Shift-Tab'), bare: keyed('Mod-Shift-b'), web: keyed('Mod-l'), press: keyed('Mod-x').replace(/\+?X$/, '') };

export const GUIDE = {
  name: 'How Outline works',
  md: `This is an outline like any other. Change what you like in it, and throw it away when you know your way.

# Writing

- Press anywhere and write. Enter begins the next line, Tab puts it under the one above, ${K.out} takes it out again.
- Type / for what a line can be: a heading, a to-do, a formula, a picture. The signs shown beside them do the same as you type.
- Select a few words, and what can be done with them stands over them.
- ${K.undo} takes back whatever you did last, whatever it was.

# Names

- Type [[ and a name, and the line leads to the outline called that. If there is none, there is now.
- Rest on a name to see what is behind it. Press it to go there, or with ${K.press} to have it beside this one.
- At the foot of an outline are the lines that name it, and those that only say its name: one press links them.
- ${K.own} makes an outline of the line you are on, with everything under it. Of selected words, it makes their name.
- Drag anything into another outline and it stands in both. It is one line: changed here, it is changed there.

# Numbers

A line with an equals sign is worked out. Take hold of a number with a line under it and pull it to the side.

- Flour: 500 g
- water = 70% of flour
- salt = 2% of flour
- dough = flour + water + salt
- loaves = 3
- each = dough / loaves

A list has its total under it, or over it.

- Materials =
  - Oak, £64
  - Brass screws, £7.50
  - Oil, £12

A table can be worked out too: type /table, and begin a cell with an equals sign. Cells copied from a spreadsheet are pasted as cells.

| What | Price | How many | Cost |
| --- | --- | --- | --- |
| Apples | £0.40 | 6 | = price * how many |
| Flour | £1.80 | 2 | = price * how many |
| All of it | | | = |

# The turtle

It goes where it is told and draws the way it went. Its numbers can be pulled too. Press a drawing to watch it being made.

\`\`\`turtle
repeat 36 [
  repeat 4 [ forward 90 right 90 ]
  right 10
]
\`\`\`

It can be taught new words, and a word can use itself:

\`\`\`turtle
to tree :size
  if :size < 6 [ stop ]
  forward :size
  left 28 tree :size * 0.72
  right 56 tree :size * 0.72
  left 28 back :size
end
colour 95
tree 60
\`\`\`

# Remembering

- Seymour Papert, Cynthia Solomon and Wally Feurzeig made the language ==Logo== in ==1967==
- Put the pencil on that line and press ${K.back}. Tomorrow it comes back at the foot of your outlines, with what is marked in it covered. What you knew comes ever more rarely.
- Without anything marked, what stands under a line is covered. With nothing under it, it is only a thought that returns.

# Collecting

- Drop in or paste pictures, films, PDFs, web pages, text from anywhere. Outline keeps its own copy, and knows where it was from.
- What moves, moves by itself: a film without its sound, round and round. Press it to hear it: it stays in the corner while you scroll, and pauses when the page is put away. Aa has a switch that keeps it all still.
- A film from the web plays where it stands, also before Outline has its own copy. If it cannot play it says so, with Try again and Open in browser.
- Write on any of it: press on a picture and type; select words in something you read and type.
- ${K.find} finds all of it by its words, its colour, its kind, its time: blue pictures last week. It also finds what can be done.
- ${K.web} looks up the word you are on, in your browser. What you send or drag back from there lands under it.
- Links and web pages always open in your browser, never inside Outline.

# Yours

- The clock at the top of a page pulls it back to any moment it has had.
- The date at the edge opens the Library grouped by date: under each day, the outlines you created or edited on it, and the items you added. There is no page per day. What you keep with no outline chosen is in the Library under “Saved for later”, grouped as the Library is, to open or to move into an outline with “Move to…”. “Saved for later” is also a name at the edge, first among the outlines: press it to see what waits, drop anything on it to save it for later.
- Aa at the edge has the colours, the typefaces, and no paper at all (${K.bare}).
${shell ? `- There is one main window, with tabs. The grid sign opens the Library there, Aa and the gear the Settings; an outline, a picture, a film or a PDF you open is a tab too, and a name at the edge is one while you work in that window. ${keyed('Mod-w')} closes a tab (the last one puts the window away), ${keyed('Mod-Shift-]')} and ${keyed('Mod-Shift-[')} go to the next and the one before. Drag a tab along the bar to move it, and out of the bar to have it float over the other apps; “Pop out” does the same.
- Nothing floats unless you asked for it. What floats has its name on it, “Dock” to put it back (as a tab of the main window, or at the edge if you pulled it loose from there) and a × to close it, all in sight all the time; Escape closes it too, once nothing is being written in it.
- Every window is made larger or smaller at any of its sides and corners, and moved by its top bar, wherever there is no button.
- When you go to another app the page goes back to the side. It can stay instead, and what stays or floats can grow faint there until the pointer is on it: Aa has both. To press what is beneath one of them, hold ${K.press} as you move onto it: it turns to glass and stays so when you let go, so the press beneath is a plain one. It is itself again when the pointer has left it.
- The sign in the ${MAC ? 'menu bar' : 'tray'} leads to all of it as well. In its menu the names at the side can be put away.
` : ''}- All of it is files in a folder on this computer. The gear (Settings, “Storage & sync”) moves that into iCloud Drive or another cloud’s folder, and your other computers have it too.

# On your phone, and in other editors

- Each outline and each day is a text in that folder too, in Pages. What you write in one is on its page here, a moment after the file has come.
- On a phone that has the folder, any editor will do that can open a folder. A new text there is a new outline here.
- A point begins with a dash, something to do with - [ ], a heading with #. A name in [[ ]] leads to the outline called that.
- Whatever is put into the folder In is taken in, on its day: a note, an address, a photograph. On an iPhone that is Share, then Save to Files. A folder in there is the outline called that.
- The last line of a text looks empty and is not: it tells Outline what you changed. It is no harm if an editor takes it away.
`,
};
