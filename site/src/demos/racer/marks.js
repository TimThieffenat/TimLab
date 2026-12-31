// Where each input and output of the network is on the road. rays: the ends of its rays, from eyes() in game.js.
// car: { x, y, angle }, as it is drawn.
export function marks({ output, index, value, seen }, rays, { x, y, angle }) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const place = ([ahead, right]) => [x + ahead * cos - right * sin, 0.1, y + ahead * sin + right * cos];
  const arrow = (...points) => ({ line: points.map(place), arrow: true });
  if (output) {
    const [wheel, pedal] = [Math.max(-1, Math.min(1, value)), value > 0 ? 1 : -1];
    return [index ? arrow([0.3 * pedal, 0], [0.9 * pedal, 0]) : arrow([0.3, 0], [0.7, 0], [1.1, 0.5 * wheel])];
  }
  if (index < rays.length) {
    const share = seen[index];
    return [{ line: [place([0, 0]), place(rays[index].map((value) => value * share))], dot: share < 1, lost: share >= 1 }];
  }
  return [arrow([0.3, 0], [0.3 + 1.5 * seen[index], 0])]; // the speed
}
