// The pilot of Rocket: a large round head on a small body, in a flight suit, with a headset. He stands on y = 0 and looks
// toward +z; he is TALL units high, of which HEAD is the middle of the head.
//   const pilot = createPilot();
//   scene.add(pilot.group);
//   pilot.update(elapsed, { mood: 'scared', turn: 0.4, listens: true });      once per frame, all of it optional
//   pilot.wave();                                                              one hand up for two seconds
//   pilot.nod();                                                               he has understood
// mood: 'calm', 'happy' or 'scared'. turn: where he looks, in radians, negative for his right, which is the left of the
// picture. listens: the end of his microphone lights up. walk: how fast he walks on the spot, 0 to 1.
import {
  CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, Group, MathUtils, Mesh, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, neon, paint } from '../scene.js';

export const TALL = 1.95;
export const HEAD = 1.38;
const { damp } = MathUtils;
// How open his mouth is, how high his eyebrows are, how wide his eyes are.
const MOODS = { calm: [0, 0, 1], happy: [0.75, 0.025, 1], scared: [0.6, 0.075, 1.3] };

export function createPilot() {
  const [white, gray, dark, green, black] = ['--mist', '--steel', '--night', '--sun', '--ink'].map(color);
  const [skin, hair] = [new Color('#dfa27f'), new Color('#4a2f22')];
  const soft = (tint, roughness = 0.6) => paint(tint, { roughness });
  const put = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const joint = (parent, x, y, z = 0) => {
    const at = new Group();
    at.position.set(x, y, z);
    parent.add(at);
    return at;
  };
  const suit = soft(white);
  const trim = soft(green, 0.5);
  const rubber = soft(dark, 0.5);
  const flesh = soft(skin, 0.55);

  const group = new Group();
  const body = joint(group, 0, 0);
  // A pear-shaped body, a belt, a collar and a badge.
  put(body, new SphereGeometry(0.3, 32, 24).scale(1, 1.18, 0.86), suit, 0, 0.62, 0);
  put(body, new TorusGeometry(0.272, 0.032, 10, 40).rotateX(Math.PI / 2).scale(1, 1, 0.88), rubber, 0, 0.48, 0);
  put(body, new RoundedBoxGeometry(0.1, 0.08, 0.04, 2, 0.012), trim, 0, 0.48, 0.25);
  put(body, new TorusGeometry(0.17, 0.045, 12, 36).rotateX(Math.PI / 2), trim, 0, 0.92, 0);
  put(body, new CylinderGeometry(0.045, 0.045, 0.02, 24).rotateX(Math.PI / 2 - 0.25), trim, 0.13, 0.76, 0.225);

  const legs = [-1, 1].map((side) => {
    const leg = joint(body, side * 0.13, 0.4);
    put(leg, new CapsuleGeometry(0.1, 0.14, 8, 18), suit, 0, -0.13, 0);
    put(leg, new SphereGeometry(0.125, 24, 16).scale(0.95, 0.75, 1.3), rubber, 0, -0.31, 0.045);
    return leg;
  });
  const arms = [-1, 1].map((side) => {
    const arm = joint(body, side * 0.25, 0.8);
    put(arm, new CapsuleGeometry(0.075, 0.2, 8, 18), suit, 0, -0.15, 0);
    put(arm, new TorusGeometry(0.07, 0.022, 8, 24).rotateX(Math.PI / 2), trim, 0, -0.27, 0);
    put(arm, new SphereGeometry(0.095, 20, 16), rubber, 0, -0.34, 0);
    return arm;
  });

  // The head: rounder at the top, with everything on its face drawn simply.
  const head = joint(group, 0, HEAD);
  put(head, new SphereGeometry(0.44, 48, 36).scale(1, 1.03, 0.95), flesh);
  for (const side of [-1, 1]) put(head, new SphereGeometry(0.075, 16, 12).scale(0.7, 1, 0.8), flesh, side * 0.435, -0.04, 0);
  const locks = soft(hair, 0.8);
  // A cap of hair, open on the face, and a lock that falls on the forehead.
  put(head, new SphereGeometry(0.465, 48, 24, 0, 2 * Math.PI, 0, 1.45).scale(1, 1.03, 0.98).rotateX(-0.5), locks, 0, 0.015, -0.015);
  for (const [x, y, z, size, turn] of [[-0.17, 0.33, 0.27, 0.15, 0.5], [0, 0.36, 0.29, 0.16, 0.15], [0.17, 0.33, 0.26, 0.14, -0.4]]) {
    put(head, new SphereGeometry(size, 24, 16).scale(1.15, 0.5, 0.65), locks, x, y, z).rotation.set(0.6, 0, turn);
  }

  const face = (x, y) => 0.418 * Math.sqrt(Math.max(0, 1 - (x / 0.44) ** 2 - (y / 0.453) ** 2)); // how far forward the skin is
  const eyes = [-1, 1].map((side) => {
    const eye = joint(head, side * 0.145, 0.02, face(0.145, 0.02));
    put(eye, new SphereGeometry(0.05, 24, 18).scale(0.82, 1.3, 0.35), soft(black, 0.15)).rotation.y = side * 0.3;
    put(eye, new SphereGeometry(0.014, 10, 8), neon(color('--apple'), 1), -0.012, 0.03, 0.017);
    return eye;
  });
  const brows = [-1, 1].map((side) => {
    const brow = put(head, new CapsuleGeometry(0.014, 0.085, 6, 12).rotateZ(Math.PI / 2), locks, side * 0.15, 0.135, face(0.15, 0.135) + 0.006);
    brow.rotation.y = side * 0.35;
    return brow;
  });
  put(head, new SphereGeometry(0.042, 20, 14).scale(1, 0.8, 0.9), flesh, 0, -0.075, face(0, -0.075) + 0.012);
  const smile = put(head, new TorusGeometry(0.085, 0.011, 8, 28, 1.9).rotateZ(-Math.PI / 2 - 0.95), soft(new Color('#7a3b33')), 0, -0.13, face(0, -0.19) + 0.006);
  const mouth = joint(head, 0, -0.2, face(0, -0.2) - 0.004);
  put(mouth, new SphereGeometry(0.08, 28, 18).scale(1, 0.8, 0.22), soft(new Color('#4a1a1a'), 0.4));
  put(mouth, new SphereGeometry(0.045, 20, 12).scale(1, 0.5, 0.3), soft(new Color('#c9635b')), 0, -0.032, 0.01);

  // The headset, with its microphone in front of the mouth.
  put(head, new TorusGeometry(0.487, 0.026, 10, 48, Math.PI), rubber, 0, 0.0, -0.02);
  for (const side of [-1, 1]) {
    put(head, new CylinderGeometry(0.125, 0.125, 0.09, 28).rotateZ(Math.PI / 2), rubber, side * 0.475, -0.03, 0);
    put(head, new CylinderGeometry(0.08, 0.08, 0.02, 24).rotateZ(Math.PI / 2), trim, side * 0.527, -0.03, 0);
  }
  const arm = new CatmullRomCurve3([[0.5, -0.1, 0.03], [0.5, -0.22, 0.2], [0.4, -0.285, 0.36], [0.24, -0.285, 0.43]].map((at) => new Vector3(...at)));
  put(head, new TubeGeometry(arm, 24, 0.013, 8), soft(gray, 0.4));
  const tip = put(head, new SphereGeometry(0.05, 20, 14).scale(1.35, 1, 1), neon(green, 0), 0.24, -0.285, 0.43);
  tip.material.color.copy(dark);

  let clock = Math.random() * 5000;
  let [open, high, wide, facing, lit, step] = [0, 0, 1, 0, 0, 0];
  let [waves, nods] = [0, 0]; // ms left
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    group,
    wave: () => (waves = 2000),
    nod: () => (nods = 420),
    update(elapsed, { mood = 'calm', turn = 0, listens = false, walk = 0 } = {}) {
      const passed = elapsed / 1000;
      clock += elapsed;
      const now = calm ? 0 : clock / 1000;
      const toward = (value, wanted, pace = 12) => (passed ? damp(value, wanted, pace, passed) : wanted);
      const [mouthOpen, browHigh, eyeWide] = MOODS[mood];
      [open, high, wide] = [toward(open, mouthOpen), toward(high, browHigh), toward(wide, eyeWide)];
      facing = toward(facing, turn, 9);
      lit = toward(lit, Number(listens));
      waves = Math.max(0, waves - elapsed);
      nods = Math.max(0, nods - elapsed);

      const blink = !calm && mood !== 'scared' && clock % 3700 < 130 ? 0.1 : 1;
      for (const eye of eyes) eye.scale.set(wide, wide * blink, 1);
      brows.forEach((brow, n) => {
        brow.position.y = 0.135 + high;
        brow.rotation.z = (n ? -1 : 1) * (mood === 'scared' ? 0.35 : 0.06);
      });
      smile.visible = open < 0.2;
      mouth.visible = !smile.visible;
      mouth.scale.set(mood === 'scared' ? 0.75 : 1.15, open * 1.25, 1);
      tip.material.emissiveIntensity = 1.6 * lit;

      const tremble = mood === 'scared' && !calm ? 0.012 * Math.sin(clock / 22) : 0;
      head.position.set(tremble, HEAD + 0.012 * Math.sin(now * 1.9), 0);
      head.rotation.set(0.28 * Math.sin((Math.PI * nods) / 420), facing, -facing * 0.18 + 0.03 * Math.sin(now * 0.8));
      step += passed * 9 * walk;
      legs.forEach((leg, n) => (leg.rotation.x = 0.6 * walk * Math.sin(step + n * Math.PI)));
      body.position.y = 0.03 * walk * Math.abs(Math.cos(step));
      const greeting = Math.min(1, waves / 250, (2000 - waves) / 250) * Number(waves > 0);
      arms.forEach((arm, n) => {
        const side = n ? 1 : -1;
        arm.rotation.set(-0.6 * walk * Math.sin(step + n * Math.PI), 0, side * (0.32 + 0.02 * Math.sin(now * 1.9)));
        if (n) arm.rotation.z += greeting * (2.1 + 0.3 * Math.sin(clock / 75));
      });
    },
  };
}
