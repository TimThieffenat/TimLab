// The snake of Snake, in a maze. There it may cross itself: the front of its body lies over the back.
import { Group } from 'three';
import { color } from '../scene.js';
import { buildBody, buildHead, buildSkin } from '../snake/view.js';
import { bendAt } from './bend.js';
import { LENGTH, MOVES } from './game.js';

const WIDE = 0.64; // next to the one of Snake, to leave room for the walls
const LIFT = 0.07; // how much higher each square of the body lies than the one behind it
const NECK = 0.35; // the head looks away from this point of the body, in squares

// crawl(path, start, options) places it and returns where its head is. path: its last squares, [x, z], newest first.
// start goes from 1 to 0 as the head goes from the second square to the first one. knock: from 0 to 1, it turns its head
// toward the wall that stops this move. first: the move it looks at before it has gone anywhere. now is in ms.
export function buildWalker() {
  const walker = new Group();
  const coat = buildSkin(color('--sun').lerp(color('--apple'), 0.45)); // paler than in Snake, to show on the green squares
  const { body, bend } = buildBody(coat.skin, Math.ceil((LENGTH - 1) / WIDE / 0.05) + 1);
  const { head, live } = buildHead(coat);
  body.scale.setScalar(WIDE);
  head.scale.setScalar(WIDE);
  walker.add(body, head);

  function crawl(path, start, { knock = 0, move, first = 2, now = 1000 } = {}) {
    if (knock) {
      path = [path[0].map((v, n) => v + MOVES[move][n]), ...path];
      start = 1 - 0.1 * knock;
    }
    const length = Math.min(LENGTH - 1, path.length - 1 - start); // it comes out of the first square
    body.visible = length > 0.05;
    if (body.visible) {
      bend((at) => {
        const [x, z] = bendAt(path, start, start + at * WIDE);
        return [x / WIDE, z / WIDE, ((LENGTH - 1 - at * WIDE) * LIFT) / WIDE];
      }, { length: length / WIDE, flat: 0.35 });
    }
    const [x, z] = bendAt(path, start, start);
    const [nx, nz] = bendAt(path, start, start + NECK);
    let turn = length > 0.01 ? Math.atan2(nz - z, x - nx) : Math.atan2(-MOVES[first][1], MOVES[first][0]);
    if (knock) {
      const aim = Math.atan2(-MOVES[move][1], MOVES[move][0]);
      turn += knock * Math.atan2(Math.sin(aim - turn), Math.cos(aim - turn)); // the short way around
    }
    head.position.set(x, (LENGTH - 1) * LIFT + 0.25, z);
    head.rotation.y = turn;
    live(now);
    return [x, z];
  }
  return { walker, crawl };
}
