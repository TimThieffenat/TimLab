// The AI of Highway: a CNN finds the vehicles in the picture of the camera, then a GRU drives. Both were trained with
// NeuroTrain by workshop/train_highway_eye.py and workshop/train_highway_ppo.py.
//   const driver = createDriver(model);
//   const { action, picture, found, seen, old, memory, renewed, maps } = driver.drive(game);     once per step
//   driver.forget();                                                                       a new run
import { createCNN, createGRU } from '../networks.js';
import { COLUMNS, picture, ROWS, sheets } from './camera.js';
import { beside, feel, LANES } from './game.js';

const CELL = 4; // dots
const SURE = 0.5; // from here on, the CNN has found something
export const DOWN = ROWS / CELL;
export const ACROSS = COLUMNS / CELL;
const { min, abs, floor } = Math;

// The cells where the CNN finds a vehicle: how sure it is, how close it is, its place across the road, is it a truck?
export function vehicles({ values }) {
  const [cells, found] = [DOWN * ACROSS, []];
  for (let n = 0; n < cells; n++) {
    if (values[n] >= SURE) found.push({ row: floor(n / ACROSS), column: n % ACROSS, sure: min(1, values[n]), close: values[cells + n], x: values[2 * cells + n], truck: values[3 * cells + n] });
  }
  return found;
}

// What the driver receives: the nearest vehicle of each lane, and if it is a truck. Cells side by side that tell the same
// thing are averaged. A near vehicle fills several: one alone is a mistake.
export function lanes(found) {
  const seen = Array(2 * LANES).fill(0);
  for (const cell of found) {
    const same = found.filter((other) => abs(other.row - cell.row) < 2 && abs(other.column - cell.column) < 2 && abs(other.close - cell.close) < 0.25 && abs(other.x - cell.x) < 0.6);
    const mean = (what) => same.reduce((sum, other) => sum + other[what], 0) / same.length;
    const [close, x, truck] = [min(1, mean('close')), mean('x'), mean('truck')];
    if (close > 0.4 && same.length < 3) continue;
    for (let lane = 0; lane < LANES; lane++) if (abs(x - (lane - 1.5)) < 0.6 && close > seen[lane]) [seen[lane], seen[LANES + lane]] = [close, truck > 0.5 ? 1 : 0];
  }
  return seen;
}

// hold: how many steps each decision lasts.
export function createDriver({ eye, gates, out, hold }) {
  const look = createCNN(eye);
  const think = createGRU({ gates, out });
  const input = new Float32Array(3 * ROWS * COLUMNS);
  let [age, decision] = [0];
  return {
    forget() {
      think.forget();
      age = 0;
    },
    drive(game) {
      if (age++ % hold) return decision;
      const grays = picture(game, new Float32Array(ROWS * COLUMNS));
      grays.forEach((gray, n) => { input[n] = (gray - 0.45) * 4; });
      sheets(game, input.subarray(ROWS * COLUMNS));
      const maps = look({ values: input, rows: ROWS, columns: COLUMNS });
      const found = vehicles(maps.at(-1));
      const seen = [...lanes(found), ...feel(game), ...beside(game)];
      decision = { picture: grays, maps, found, seen, ...think(seen) };
      return decision;
    },
  };
}
