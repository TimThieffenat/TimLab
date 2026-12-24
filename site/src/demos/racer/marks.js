// Where each input and output of the network is on the road. rays: the ends of its rays, from oval() in game.js.
// car: { x, y, angle }, as it is drawn.
export function marks({ output, index, seen }, rays, { x, y, angle }) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const place = ([ahead, right]) => [x + ahead * cos - right * sin, 0.1, y + ahead * sin + right * cos];
  const arrow = (...points) => ({ line: points.map(place), arrow: true });
  const side = (n) => (n % 3 ? (n % 3 === 1 ? -1 : 1) : 0); // straight on, left, right
  if (output) {
    const turn = side(index);
    const steer = arrow([0.3, 0], [0.7, 0], [1.1, 0.5 * turn]);
    return index < 3 ? [steer] : [arrow([-0.3, 0], [-0.9, 0]), ...(turn ? [steer] : [])];
  }
  if (index < rays.length) {
    const share = seen[index];
    return [{ line: [place([0, 0]), place(rays[index].map((value) => value * share))], dot: share < 1, lost: share >= 1 }];
  }
  return [
    () => [arrow([0.3, 0], [0.3 + 1.5 * seen[index], 0])],
    () => [arrow([0, 0], [0, 1.5 * seen[index]])],
    () => [arrow([0.3, 0], [0.7, 0], [1.1, 0.5 * seen[index]])],
  ][index - rays.length]();
}
