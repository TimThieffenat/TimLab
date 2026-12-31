// Where the body of the snake lies in the maze.
const TURN = 0.2; // radius of the loop it makes to turn around in a dead end, in squares
const DEEP = -0.1; // the middle of this loop, past the middle of the square

export const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => clamp(value) ** 2 * (3 - 2 * clamp(value));

// The loop, for t from 0 to 1: how far past the middle of the square, and how far aside.
function loop(t) {
  const arc = (TURN * Math.PI) / 2;
  const far = 2 * Math.abs(t - 0.5) * (arc + 0.5 + DEEP); // from the end of the loop
  const side = t < 0.5 ? 1 : -1;
  if (far < arc) return [DEEP + TURN * Math.cos(far / TURN), side * TURN * Math.sin(far / TURN)];
  return [DEEP + arc - far, side * TURN * (1 - smooth((far - arc) / (0.5 + DEEP)))];
}

// A point `s` squares behind the middle of the newest square. path: its last squares, [x, z], newest first. The head goes
// through the middle of the squares, and the corners it has passed get round. start: where the head is, on the same scale.
export function bendAt(path, start, s) {
  const i = Math.min(Math.round(s), path.length - 1);
  const [here, newer = here, older = here] = [path[i], path[i - 1], path[i + 1]];
  const t = clamp(s - i + 0.5); // from the side of the newer square to the side of the older one
  const toward = t < 0.5 ? newer : older;
  const straight = here.map((v, n) => v + (toward[n] - v) * Math.abs(t - 0.5));
  if (i === 0 || i === path.length - 1) return straight;
  const [dx, dz] = [newer[0] - here[0], newer[1] - here[1]];
  let curve = here.map((v, n) => v + ((1 - t) ** 2 * (newer[n] - v) + t * t * (older[n] - v)) / 2);
  if (newer[0] === older[0] && newer[1] === older[1]) {
    const [past, aside] = loop(t);
    curve = [here[0] - dx * past - dz * aside, here[1] - dz * past + dx * aside];
  }
  const round = smooth((i - start) / 0.6);
  return straight.map((v, n) => v + round * (curve[n] - v));
}
