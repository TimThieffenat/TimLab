// NeuroTrain page: k nearest neighbors. A circle grows around a new point until it holds five others, which then vote.
import { TorusGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { neighbors } from './algorithms.js';
import { balls, createGround, groups, link, pulse, stand } from './field.js';
import { crescents } from './learner.js';
import { add, ease, paint } from './parts.js';

const VOTERS = 5;
const TURN = 4.2; // seconds for one new point

export const still = 3;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 33, 0.5);
  const points = crescents(70);
  const places = points.map(({ at }) => at);
  const ground = createGround(scene, { x: size / 2, z: size / 2, cols: 27, rows: 18, rise: 0 });
  ground.draw(() => 0);
  const lift = 0.6;

  // Six new points, half of them where the neighbors disagree.
  const tries = Array.from({ length: 80 }, () => {
    const at = [Math.random() * 2 - 1, Math.random() * 1.5 - 0.75];
    const voters = neighbors(places, at, VOTERS);
    const votes = voters.filter(({ index }) => points[index].group).length;
    return { at, voters, group: Number(votes > VOTERS / 2), split: votes % VOTERS > 0 };
  }).filter(({ voters }) => voters[0].distance > 0.06 && voters.at(-1).distance < 0.5);
  const [split, agreed] = [true, false].map((wanted) => tries.filter((one) => one.split === wanted).slice(0, 3));
  const visitors = agreed.flatMap((one, n) => (split[n] ? [split[n], one] : [one]));
  const material = paint(color('--apple'));
  for (const { at, voters } of visitors) {
    const [x, z] = ground.place(at);
    for (const voter of voters) {
      const [x2, z2] = ground.place(places[voter.index]);
      voter.link = link(scene, [x, lift, z], [x2, lift, z2], material, 0.12);
    }
  }
  const circle = add(scene, new TorusGeometry(1, 0.012, 8, 96), paint(color('--apple')));
  circle.rotation.x = Math.PI / 2;
  const dots = balls(scene, points.length + 1, 0.36);

  return (seconds) => {
    const turn = Math.floor(seconds / TURN) % visitors.length;
    const t = seconds % TURN;
    const { at, voters, group } = visitors[turn];
    const leaving = 1 - ease(t, TURN - 0.5, TURN - 0.1);
    const radius = voters.at(-1).distance * ease(t, 0.6, 2.2);
    const [x, z] = ground.place(at);
    circle.position.set(x, lift, z);
    circle.scale.setScalar(Math.max(0.01, radius * ground.unit));
    circle.visible = radius > 0 && leaving > 0.5;
    visitors.forEach((visitor) => visitor.voters.forEach((voter) => voter.link.grow(
      visitor === visitors[turn] && radius >= voter.distance * 0.995 ? leaving * ease(t, 2.1, 2.5) : 0)));
    points.forEach((point, n) => {
      const [px, pz] = ground.place(point.at);
      const voter = voters.find(({ index }) => index === n);
      dots.put(n, px, lift, pz, voter && radius >= voter.distance * 0.995 ? 1 + 0.4 * leaving : 1, groups[point.group]);
    });
    const chosen = ease(t, 2.6, 2.9);
    const tint = color('--apple').lerp(groups[group], chosen);
    dots.put(points.length, x, lift + 3 * (1 - ease(t, 0, 0.4)), z, leaving * (1.5 + 0.6 * pulse(t, 2.6, 0.6)) * ease(t, 0, 0.3), tint);
    dots.done();
  };
}
