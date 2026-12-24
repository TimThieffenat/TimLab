// What the camera on the roof of Zoom sees: a small gray picture, worked out ray by ray. The CNN reads it. An exact copy
// of workshop/games/highway_camera.py: change one and you must change the other.
import { LANES, WIDE } from './game.js';

export const ROWS = 40;
export const COLUMNS = 96;
const HIGH = 0.9; // above the wheels
const FIELD = [0.7, 0.75]; // how wide and how high the picture is, one tile away
const SHADES = [0.55, 0.8, 0.35, 0.45, 0.65, 0.3, 0.4];

const { min, max, abs, floor } = Math;

// How high the top of the picture looks. The camera leans down as Zoom climbs, to show where it will land.
const tilt = (car) => 0.1 - 0.12 * car.y;

// Fills `out`, row by row, with grays from 0 to 1.
export function picture({ car, traffic }, out) {
  const eye = car.y + HIGH;
  const ahead = traffic.map((t, n) => ({ t, shade: SHADES[n % SHADES.length] })).filter(({ t }) => t.used && t.s + t.long / 2 >= car.s);
  for (let row = 0; row < ROWS; row++) {
    const slope = tilt(car) - ((row + 0.5) / ROWS) * FIELD[1];
    for (let column = 0; column < COLUMNS; column++) {
      const aside = ((column + 0.5 - COLUMNS / 2) / (COLUMNS / 2)) * FIELD[0];
      let far = 1e9;
      let gray = 0.75; // the sky
      if (slope < 0) {
        far = eye / -slope;
        const x = car.x + aside * far;
        gray = 0.2;
        if (abs(x) < LANES / 2 + 0.3) {
          const line = x + LANES / 2 - floor(x + LANES / 2 + 0.5);
          const painted = abs(line) < 0.04 + 0.004 * far && abs(x) < LANES / 2 + 0.2 && (abs(x) > LANES / 2 - 0.5 || (car.s + far) % 4 < 1.5);
          gray = painted ? 0.9 : 0.4;
        }
      }
      for (const { t, shade } of ahead) {
        // Where the ray enters and leaves the box, along s, x then y.
        let near = t.s - t.long / 2 - car.s;
        let last = t.s + t.long / 2 - car.s;
        let face = 1;
        const [enter, leave] = [t.x - WIDE / 2 - car.x, t.x + WIDE / 2 - car.x];
        const side = (aside < 0 ? leave : enter) / aside;
        if (side > near) [near, face] = [side, 0.7];
        last = min(last, (aside < 0 ? enter : leave) / aside);
        const [low, top] = [-eye, t.tall - eye];
        const over = (slope < 0 ? top : low) / slope;
        if (over > near) [near, face] = [over, 1.25];
        last = min(last, (slope < 0 ? low : top) / slope);
        if (near < last && near > 0 && near < far) [far, gray] = [near, shade * face];
      }
      out[row * COLUMNS + column] = far < 1e9 ? gray + (0.75 - gray) * (far / (far + 60)) : gray;
    }
  }
  return out;
}

// Two more pictures for the CNN, made of the height and place of the camera, which Zoom knows: how close the road is at
// each dot, and where across the road. The sky counts as the end of the road. Filled one after the other.
export function sheets({ car }, out) {
  for (let row = 0; row < ROWS; row++) {
    const slope = tilt(car) - ((row + 0.5) / ROWS) * FIELD[1];
    const far = slope < 0 ? min(30, (car.y + HIGH) / -slope) : 30;
    for (let column = 0; column < COLUMNS; column++) {
      const aside = ((column + 0.5 - COLUMNS / 2) / (COLUMNS / 2)) * FIELD[0];
      const n = row * COLUMNS + column;
      out[n] = 2 / (1 + far / 6) - 1;
      out[ROWS * COLUMNS + n] = min(3, max(-3, car.x + aside * far)) / 2;
    }
  }
  return out;
}
