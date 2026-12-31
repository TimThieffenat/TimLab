// The best scores of each game, of the visitors and of the AIs, kept in this browser only. Scores.astro shows them.
//   save('snake 12', { score: 40, less: 512 });                             the visitor; less: what separates equal scores, the lowest first
//   save('snake 12', { score: 97, ai: ['AI, {n} generations', { n: 500 }] });   an AI, by the text that names it
//   record('highway')                                                       the best score of the visitor, 0 without one
//   adopt('highway', kilometers);                                           takes the record kept before there were scores, in its own unit
const KEY = 'scores';
const NAME = 'player-name';
let kept; // { board: [{ name or ai, score, less }] }
let named;

// What each game counts. of: the setting whose value separates the boards of a game. low: the lowest score wins.
export const GAMES = {
  bullseye: { low: true, of: 'bullseye-course' },
  snake: { of: 'board' },
  flappy: {},
  highway: {},
  rocket: {},
};

function read() {
  try { kept ??= JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { kept ??= {}; } // a browser that keeps nothing: they last as long as the page
  return kept;
}

function write() {
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* same */ }
  globalThis.document?.dispatchEvent(new Event('scores'));
}

export function playerName() {
  try { named ??= localStorage.getItem(NAME) ?? ''; } catch { named ??= ''; }
  return named;
}

const lowest = (board) => GAMES[board.split(' ')[0]].low;
const order = (board) => (a, b) => (lowest(board) ? a.score - b.score : b.score - a.score) || (a.less ?? 0) - (b.less ?? 0);
const same = (a, b) => JSON.stringify(a.ai ?? a.name) === JSON.stringify(b.ai ?? b.name);

// One line for each player and each AI: the best score of each.
function put(board, line) {
  const lines = (read()[board] ??= []);
  const n = lines.findIndex((other) => same(other, line));
  if (n < 0) lines.push(line);
  else if (order(board)(line, lines[n]) < 0) lines[n] = line;
  else return false;
  lines.sort(order(board));
  return true;
}

// Whether it is the best score yet of this player or this AI.
export function save(board, { score, less, ai }) {
  if (!score) return false; // nothing to be proud of
  if (!put(board, { ...(ai ? { ai } : { name: playerName() }), score, less })) return false;
  write();
  return true;
}

export const record = (board) => read()[board]?.find((line) => line.name === playerName())?.score ?? 0;

export function adopt(board, inUnits) {
  if (read()[board]?.some(({ ai }) => !ai)) return;
  let old = 0;
  try { old = Number(localStorage.getItem(`${board}-record`)); } catch { /* none */ }
  save(board, { score: inUnits(old) });
}

// The first name given takes the scores made without one.
export function rename(name) {
  if (name === playerName()) return;
  if (!named) {
    for (const [board, lines] of Object.entries(read())) {
      const mine = lines.findIndex((line) => line.name === '');
      if (mine >= 0) put(board, { ...lines.splice(mine, 1)[0], name });
    }
  }
  named = name;
  try { localStorage.setItem(NAME, name); } catch { /* same */ }
  write();
}

// The first ten lines of a board with their places, and those of the visitors further down.
export const ranking = (board) => (read()[board] ?? []).map((line, n) => ({ ...line, place: n + 1 })).filter(({ ai, place }) => place <= 10 || !ai);

// Another tab may have played.
globalThis.window?.addEventListener('storage', ({ key }) => {
  if (key !== KEY && key !== NAME) return;
  kept = named = undefined;
  document.dispatchEvent(new Event('scores'));
});
