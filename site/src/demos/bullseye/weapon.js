// What the player holds: a short carbine in two gloved hands. It hangs from the camera, so -z is ahead.
//   const weapon = buildWeapon();   camera.add(weapon.body);
//   weapon.kick();                  at each shot
//   weapon.update(elapsed, { speed, side, fall, turn, ready });
//     speed and side from -1 to 1, fall in meters per second, turn [yaw, pitch] since the last picture, ready from 0 to 1
// weapon.muzzle is the end of the barrel, where shots start from.
import { Group, Object3D, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { box, merged, solid } from '../parts.js';
import { color, metal, neon, paint } from '../scene.js';
import { addGlove, armor, sleeve, soft, tube, WRIST } from '../soldier/armor.js';

const HOME = [0.185, -0.2, -0.5];
const quiet = (mesh) => Object.assign(mesh, { castShadow: false, receiveShadow: false });

// The carbine and the two gloves that hold it. Their arms are up to the caller: wrists are where they start.
//   const { body, muzzle, charge, wrists } = buildCarbine(armor());
export function buildCarbine({ dark, rubber, leather }) {
  const [night, steel, bright] = ['--night', '--steel', '--sun'].map(color);
  const body = new Group();
  const pale = metal(steel.clone().lerp(night, 0.25), { metalness: 0.6, roughness: 0.34 });
  const part = (material, shapes) => {
    const mesh = quiet(solid(merged(shapes), material));
    body.add(mesh);
    return mesh;
  };

  part(dark, [
    soft(0.052, 0.07, 0.3, 0, 0, 0, 0.012), // the receiver
    soft(0.044, 0.052, 0.17, 0, -0.002, -0.215, 0.014), // the handguard
    soft(0.036, 0.13, 0.05, 0, -0.095, -0.055, 0.008).rotateX(0.12), // the magazine
    soft(0.034, 0.1, 0.045, 0, -0.078, 0.095, 0.012).rotateX(-0.28), // the grip
    soft(0.036, 0.062, 0.12, 0, -0.012, 0.2, 0.012), // the stock
    ...Array.from({ length: 9 }, (_, n) => box(0.024, 0.007, 0.011, 0, 0.042, 0.1 - 0.036 * n)), // the rail
    box(0.008, 0.006, 0.05, 0, -0.062, 0.045), box(0.008, 0.026, 0.006, 0, -0.05, 0.02), // around the trigger
  ]);
  part(pale, [
    soft(0.057, 0.026, 0.25, 0, 0.018, 0.01, 0.007),
    tube(-0.29, -0.4, 0.0105, 0, 0.004), tube(-0.355, -0.41, 0.0165, 0, 0.004),
    ...[-1, 1].flatMap((side) => Array.from({ length: 4 }, (_, n) => box(0.003, 0.02, 0.018, side * 0.0225, 0, -0.17 - 0.03 * n))),
    ...[-1, 1].map((side) => tube(0.002, -0.002, 0.006, side * 0.027, -0.018)),
  ]);
  part(rubber, [tube(-0.408, -0.4115, 0.0095, 0, 0.004), soft(0.04, 0.07, 0.012, 0, -0.014, 0.264, 0.005), box(0.003, 0.016, 0.06, 0.029, 0.018, -0.02)]);

  // The sight: a small frame around a green dot, right under the line of fire.
  part(dark, [
    soft(0.03, 0.012, 0.05, 0, 0.049, 0.045, 0.004),
    ...[-1, 1].map((side) => soft(0.0045, 0.03, 0.016, side * 0.0175, 0.068, 0.045, 0.002)),
    soft(0.0395, 0.0045, 0.02, 0, 0.0835, 0.044, 0.002),
  ]);
  const glass = part(paint(bright, { transparent: true, opacity: 0.1, roughness: 0.1, depthWrite: false }), [box(0.031, 0.028, 0.001, 0, 0.068, 0.043)]);
  glass.renderOrder = 1;
  part(neon(bright, 2.2), [box(0.0035, 0.0035, 0.001, 0, 0.068, 0.045)]);
  // This strip empties at each shot, and fills up again when the next one is ready.
  const charge = part(neon(bright, 1.5), [box(0.002, 0.007, 0.13, -0.0275, 0, -0.065)]);
  charge.position.z = 0.065;

  const wrists = [[-1, [0, -0.004, -0.225], [0, 0, 0.5]], [1, [0, -0.078, 0.095], [Math.PI / 2 - 0.28, 0, 1.9]]].map(([side, at, turn]) => {
    const hand = new Group();
    hand.position.set(...at);
    hand.rotation.set(...turn);
    const sided = new Group();
    addGlove(sided, side, leather, quiet);
    hand.add(sided);
    body.add(hand);
    hand.updateMatrix();
    return new Vector3(side * WRIST[0], WRIST[1], WRIST[2]).applyMatrix4(hand.matrix);
  });
  const muzzle = new Object3D();
  muzzle.position.set(0, 0.004, -0.42);
  body.add(muzzle);
  return { body, muzzle, charge, wrists };
}

export function buildWeapon() {
  const cloth = armor();
  const { body, muzzle, charge, wrists } = buildCarbine(cloth);
  // The arms go back from the wrists, along z.
  const pieces = sleeve().map(([name, shapes]) => [merged(shapes), cloth[name]]);
  wrists.forEach((wrist, n) => {
    const arm = new Group();
    arm.position.copy(wrist);
    arm.lookAt(wrist.clone().add(new Vector3(...[[-0.42, -0.5, 1], [0.3, -0.5, 1]][n])));
    for (const piece of pieces) arm.add(quiet(solid(...piece)));
    body.add(arm);
  });

  let [recoil, walked, sway, tip, drop] = [0, 0, 0, 0, 0];
  function update(elapsed, { speed, side, fall, turn, ready }) {
    const ease = (ms) => 1 - Math.exp(-elapsed / ms);
    const still = calm ? 0 : 1;
    recoil += (0 - recoil) * ease(70);
    walked += elapsed * 0.0098 * Math.abs(speed);
    sway += (Math.max(-0.06, Math.min(0.06, turn[0] * 0.9)) - sway) * ease(90);
    tip += (Math.max(-0.05, Math.min(0.05, turn[1] * 0.9)) - tip) * ease(90);
    drop += (Math.max(-0.05, Math.min(0.06, fall * 0.008)) - drop) * ease(110);
    const step = still * Math.abs(speed);
    body.position.set(
      HOME[0] + still * (0.4 * sway) + step * 0.009 * Math.cos(walked) - 0.006 * side,
      HOME[1] + still * (drop - 0.4 * tip) - step * 0.011 * Math.abs(Math.sin(walked)) + 0.012 * recoil,
      HOME[2] + 0.055 * recoil,
    );
    body.rotation.set(0.11 * recoil + still * (-1.1 * tip + 0.6 * drop), still * 1.2 * sway + 0.015, still * (0.7 * sway - 0.05 * side) + 0.02 * step * Math.sin(walked));
    charge.scale.z = Math.max(0.02, ready);
  }
  return { body, muzzle, kick: () => { recoil = 1; }, update };
}
