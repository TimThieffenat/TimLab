// How a flock flies. Nobody leads it: each bird looks at its neighbors and follows three rules (Craig Reynolds, 1987):
// keep some distance, go the same way, stay with the others. Here it also stays in its sky, follows the pointer from a
// distance, and flees it when it comes close.
// The sky is seen from above: x to the right, z down, y toward the viewer. Speeds are in tiles per second.
const SIGHT = 1.5;
const ROOM = 0.8; // the distance they keep
const FEAR = 2.6;
const AROUND = 5; // how far from the pointer they circle when they follow it
const [SLOW, FAST, SCARED] = [2, 3.4, 6];
const HEIGHT = [1, 2.6];

export class Flock {
  // sky is { x, z, width, depth }, around its middle. It can change at any time.
  constructor(count, sky, random = Math.random) {
    this.sky = sky;
    this.time = random() * 100;
    this.birds = Array.from({ length: count }, () => ({
      x: sky.x + (random() - 0.5) * sky.width * 0.5,
      y: HEIGHT[0] + random() * (HEIGHT[1] - HEIGHT[0]),
      z: sky.z + (random() - 0.5) * sky.depth * 0.5,
      vx: SLOW, vy: 0, vz: random() - 0.5,
      turn: 0, // how hard it turns, for the view
      fear: 0, // from 0 to 1
    }));
  }

  // The view moved over the page, and the birds did not. They wait no farther than `most` from the middle, to be back soon.
  slide(distance, most) {
    const middle = this.birds.reduce((sum, { z }) => sum + z, 0) / this.birds.length;
    const moved = Math.max(this.sky.z - most, Math.min(this.sky.z + most, middle - distance)) - middle;
    for (const bird of this.birds) bird.z += moved;
  }

  // danger is what they flee, { x, z }, or null. They also follow it when following is true.
  step(seconds, danger, following = false) {
    const { birds, sky } = this;
    this.time += seconds;
    // The place they all like moves around the sky, or around the pointer.
    let goalX = sky.x + sky.width * 0.36 * Math.sin(this.time * 0.43);
    let goalZ = sky.z + sky.depth * 0.26 * Math.sin(this.time * 0.71 + 1);
    if (danger && following) {
      const within = (value, middle, size) => Math.max(middle - size * 0.4, Math.min(middle + size * 0.4, value));
      goalX = within(danger.x + AROUND * Math.sin(this.time * 0.6), sky.x, sky.width);
      goalZ = within(danger.z + AROUND * Math.cos(this.time * 0.6), sky.z, sky.depth);
    }
    // Everybody looks first, then everybody moves.
    const pushes = birds.map((bird) => {
      let [seen, x, y, z, vx, vz, awayX, awayY, awayZ] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (const other of birds) {
        const [dx, dy, dz] = [other.x - bird.x, other.y - bird.y, other.z - bird.z];
        const far = dx * dx + dy * dy + dz * dz;
        if (far > SIGHT * SIGHT || other === bird) continue;
        seen++;
        x += dx; y += dy; z += dz;
        vx += other.vx; vz += other.vz;
        if (far > ROOM * ROOM) continue;
        const push = 1 / Math.max(far, 0.01);
        awayX -= dx * push; awayY -= dy * push; awayZ -= dz * push;
      }
      const share = 1 / Math.max(1, seen);
      let ax = (goalX - bird.x) * 0.16 + awayX * 0.9 + (seen ? x * share * 0.7 + (vx * share - bird.vx) * 1.8 : 0);
      let ay = (HEIGHT[0] + HEIGHT[1]) / 2 - bird.y + awayY * 0.5 + y * share * 0.5 - bird.vy;
      let az = (goalZ - bird.z) * 0.3 + awayZ * 0.9 + (seen ? z * share * 0.7 + (vz * share - bird.vz) * 1.8 : 0);
      // The closer to the edge, the stronger the way back.
      const outX = (bird.x - sky.x) / (sky.width / 2);
      const outZ = (bird.z - sky.z) / (sky.depth / 2);
      if (Math.abs(outX) > 0.8) ax -= (outX - 0.8 * Math.sign(outX)) * 40;
      if (Math.abs(outZ) > 0.8) az -= (outZ - 0.8 * Math.sign(outZ)) * 40;
      if (danger) {
        const [dx, dz] = [bird.x - danger.x, bird.z - danger.z];
        const far = Math.hypot(dx, dz) || 0.01;
        if (far < FEAR) {
          bird.fear = 1;
          ax += (dx / far) * (FEAR - far) * 26;
          az += (dz / far) * (FEAR - far) * 26;
        }
      }
      return [ax, ay, az];
    });
    birds.forEach((bird, n) => {
      const [ax, ay, az] = pushes[n];
      bird.fear *= Math.exp(-seconds * 1.6);
      bird.vx += ax * seconds;
      bird.vy += ay * seconds;
      bird.vz += az * seconds;
      const speed = Math.hypot(bird.vx, bird.vz) || 0.01;
      const limit = Math.min(FAST + (SCARED - FAST) * bird.fear, Math.max(SLOW, speed)) / speed;
      bird.vx *= limit;
      bird.vz *= limit;
      const turn = (bird.vx * az - bird.vz * ax) / (speed * limit) / 9;
      bird.turn += (Math.max(-1, Math.min(1, turn)) - bird.turn) * Math.min(1, seconds * 6);
      bird.x += bird.vx * seconds;
      bird.y += bird.vy * seconds;
      bird.z += bird.vz * seconds;
    });
  }
}
