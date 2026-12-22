// Drivers that know the track, to race against until AIs are trained. They are not AIs.
// speed is how fast they dare to enter a bend, in tiles per step.
export function botAction(game, speed) {
  const { track, reached } = game;
  const exit = (i) => {
    const n = Math.min(i, track.length);
    return [0, 1].map((axis) => track.tiles[n][axis] + 0.5 + track.exits[n][axis] / 2);
  };
  const [tx, ty] = exit(reached);
  const [nx, ny] = exit(reached + 1);
  const distance = Math.hypot(tx - game.x, ty - game.y);
  const blend = Math.max(0, 1 - distance / 0.45); // starts looking at the next exit before reaching this one
  const dx = tx + (nx - tx) * blend - game.x;
  const dy = ty + (ny - ty) * blend - game.y;
  const side = game.heading[0] * dy - game.heading[1] * dx;
  const steer = side > 0.05 ? 2 : side < -0.05 ? 1 : 0;
  const tooFast = [0, 1, 2, 3].some((k) =>
    track.bend(reached + k) && game.speed > speed + Math.max(0, k - 1 + distance) * speed * 0.5);
  return tooFast ? steer + 3 : steer;
}
