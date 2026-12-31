// The player of Bullseye in the room of the Sandbox page (range.js), seen from the outside, with its targets and its shots.
//   const move = buildShooter(scene);
//   move(room, share, elapsed);        at every frame
import { CylinderGeometry, Group, Mesh, Vector3 } from 'three';
import { HOLD } from '../bullseye/driver.js';
import { SPEED } from '../bullseye/game.js';
import { createTargets } from '../bullseye/targets.js';
import { color, glow, ray } from '../scene.js';
import { armor } from '../soldier/armor.js';
import { buildSoldier } from '../soldier/body.js';
import { inRoom, SMALL } from './range.js';

const LARGE = 2.3; // it is thin: at its real size, nobody would see it next to the others
const FLASH = 90; // ms

export function buildShooter(scene) {
  const course = new Group(); // in the meters of the shooter
  course.position.set(inRoom(0), 0.012, inRoom(0, 1));
  course.scale.setScalar(SMALL);
  scene.add(course);
  const targets = createTargets(course);
  const soldier = buildSoldier({ armed: true, materials: armor(3.2) }); // paler, as it is seen from far above
  const { body } = soldier;
  body.scale.setScalar(LARGE);

  const [sun, mist] = ['--sun', '--mist'].map(color);
  const trace = new Mesh(new CylinderGeometry(0.024, 0.024, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), ray({ color: sun.clone().multiplyScalar(2) }));
  const lights = [glow(sun.clone().lerp(mist, 0.5).multiplyScalar(2), 1, 1), glow(mist, 0.9, 1)]; // where the shot starts, and where it ends
  course.add(body, trace, ...lights);

  let [known, seen, age] = [null, null, Infinity];
  const [from, to] = [new Vector3(), new Vector3()];
  return ({ range, before: { shooter: was }, shot }, share, elapsed) => {
    if (range.targets !== known) targets.set(known = range.targets);
    targets.draw(range, 1 - HOLD * (1 - share), elapsed);

    body.position.set(...['x', 'y', 'z'].map((axis) => was[axis] + (range[axis] - was[axis]) * share));
    body.rotation.y = was.yaw + Math.atan2(Math.sin(range.yaw - was.yaw), Math.cos(range.yaw - was.yaw)) * share;
    const [c, s] = [Math.cos(range.yaw), Math.sin(range.yaw)];
    soldier.pose(elapsed, { ahead: (-range.vx * s - range.vz * c) / SPEED, side: (range.vx * c - range.vz * s) / SPEED, pitch: range.pitch, air: range.air > 0 });

    age += elapsed;
    if (shot && shot !== seen) {
      [seen, age] = [shot, 0];
      soldier.kick();
    }
    const bright = Math.max(0, 1 - age / FLASH);
    for (const light of [trace, ...lights]) {
      light.visible = bright > 0;
      light.material.opacity = bright;
    }
    if (!bright) return;
    course.updateMatrixWorld();
    lights[0].position.copy(course.worldToLocal(soldier.muzzle.getWorldPosition(from)));
    trace.position.copy(from);
    lights[1].position.copy(to.set(...seen.at));
    trace.scale.z = from.distanceTo(to);
    trace.lookAt(course.localToWorld(to));
  };
}
