// Where each input and output of a network is on the field. player: 0 on the left, 1 on the right. x, y and tops are what is drawn.
import { PADDLE, SIZE } from './game.js';

const HIGH = 0.5;
const MIDDLE = SIZE / 2;

export function marks({ output, index }, player, { x, y, vx, vy, tops }) {
  const ball = [x + 0.5, HIGH, y + 0.5];
  const paddle = (n) => [n ? SIZE - 0.5 : 0.5, HIGH, tops[n] + PADDLE / 2];
  const whole = (n) => ({ line: [-1, 1].map((end) => [paddle(n)[0], HIGH, paddle(n)[2] + (end * PADDLE) / 2]), wide: 0.8 });
  if (output) {
    if (!index) return [whole(player)];
    const [px, , pz] = paddle(player);
    const way = index === 1 ? -1 : 1;
    return [{ line: [[px, HIGH, pz], [px, HIGH, pz + way * (PADDLE / 2 + 1.2)]], arrow: true }];
  }
  return [
    () => [{ line: [[MIDDLE, HIGH, ball[2]], ball], dot: true }],
    () => [{ line: [[ball[0], HIGH, MIDDLE], ball], dot: true }],
    () => [{ line: [ball, [ball[0] + 5 * vx, HIGH, ball[2]]], arrow: true }],
    () => [{ line: [ball, [ball[0], HIGH, ball[2] + 5 * vy]], arrow: true }],
    () => [whole(player)],
    () => [whole(1 - player)],
  ][index]();
}
