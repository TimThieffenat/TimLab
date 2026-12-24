// Hoot, a robot owl, about 1 tall. It stands on y = 0 and looks along z, toward the camera.
//   const owl = createOwl();
//   scene.add(owl.group);
//   owl.update({ elapsed, mood: 'think', look: [0.4, 0.1] });     once per frame
// mood: 'idle', 'think' (the head tilts, the eyes narrow), 'talk' (the beak moves),
// 'happy' (wings up and hops) or 'sad' (the head hangs).
// look: how far it looks to its left and up, in radians.
// flap: only when it flies, how high its wings are, in radians: 0 along the body, 1.5 straight out. The feet fold under it.
// owl.neck is the head alone, with its neck. owl.spin() turns its head all the way around, as owls almost can.
import { BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, MathUtils, Mesh, Shape, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { color, metal, neon, paint } from '../scene.js';

const SPIN = 1100; // ms for the head to go all the way around
const BLINK = 170; // ms

function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// A flat feather that hangs from its top: wide, then round at the end.
function feather(wide, long, thick) {
  const shape = new Shape();
  shape.moveTo(-wide * 0.42, 0);
  shape.lineTo(wide * 0.42, 0);
  shape.bezierCurveTo(wide * 0.62, -long * 0.6, wide * 0.3, -long * 0.9, 0, -long);
  shape.bezierCurveTo(-wide * 0.3, -long * 0.9, -wide * 0.62, -long * 0.6, -wide * 0.42, 0);
  return new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.5, bevelThickness: thick * 0.5, bevelSegments: 2, curveSegments: 10 });
}

// Half the width of the body at each height.
const OUTLINE = [[0, 0.1], [0.13, 0.105], [0.215, 0.17], [0.262, 0.28], [0.27, 0.38], [0.25, 0.5], [0.205, 0.6], [0.13, 0.655], [0, 0.66]];
function widthAt(y) {
  const n = OUTLINE.findIndex(([, high]) => high > y);
  const [[a, low], [b, high]] = [OUTLINE[n - 1], OUTLINE[n]];
  return MathUtils.mapLinear(y, low, high, a, b);
}

export function createOwl() {
  const shell = metal(color('--mist').lerp(color('--steel'), 0.45), { metalness: 0.55, roughness: 0.36 });
  const plate = metal(color('--steel').multiplyScalar(0.62), { metalness: 0.7, roughness: 0.38 });
  const dark = metal(color('--night').multiplyScalar(0.7), { roughness: 0.42 });
  const glass = metal(color('--ink').multiplyScalar(0.4), { metalness: 0.9, roughness: 0.1 });
  const light = neon(color('--sun'), 1.7);
  const beakShell = paint(color('--night').multiplyScalar(0.45), { metalness: 0.5, roughness: 0.3 });

  const group = new Group();
  const body = new Group(); // leans and hops, above the feet
  group.add(body);
  body.add(solid(new LatheGeometry(OUTLINE.map(([x, y]) => new Vector2(x, y)), 48), shell));

  // The breast: rows of small feathers, one over the other, and a lit one in the middle, like a heart.
  const scale = feather(0.082, 0.105, 0.008);
  let heart;
  for (let row = 0; row < 5; row++) {
    const y = 0.27 + row * 0.066;
    const count = [5, 6, 7, 6, 5][row];
    for (let n = 0; n < count; n++) {
      const turn = (n - (count - 1) / 2) * 0.285;
      const wide = widthAt(y);
      const out = wide + [0.012, 0.014, 0.018, 0.017, 0.012][row];
      const middle = row === 2 && n === (count - 1) / 2;
      const one = solid(scale, middle ? light : (row + n) % 2 ? plate : shell, Math.sin(turn) * out, y, Math.cos(turn) * out);
      one.rotation.set(Math.atan((wide - widthAt(y - 0.1)) / 0.1) - 0.09, turn, 0, 'YXZ'); // follows the body
      body.add(one);
      if (middle) heart = one;
    }
  }

  // Each wing turns around the shoulder: three long feathers under a round plate.
  const wings = [1, -1].map((side) => {
    const wing = new Group();
    wing.position.set(side * 0.225, 0.56, -0.01);
    for (const [wide, long, back, material] of [[0.2, 0.44, -0.075, dark], [0.2, 0.37, 0, plate], [0.19, 0.28, 0.06, shell]]) {
      const one = solid(feather(wide, long, 0.014), material, side * (0.03 + (back + 0.075) * 0.13), 0, back);
      one.rotation.y = side * Math.PI / 2;
      wing.add(one);
    }
    const shoulder = solid(new SphereGeometry(0.082, 28, 18), shell, side * 0.02, 0.005, 0.005);
    shoulder.scale.set(0.62, 1, 1.35);
    wing.add(shoulder);
    body.add(wing);
    return wing;
  });

  for (const [turn, long] of [[-0.28, 0.27], [0.28, 0.27], [0, 0.31]]) {
    const one = solid(feather(0.12, long, 0.012), turn ? plate : dark, turn * 0.16, 0.27, -0.2);
    one.rotation.set(0.45, 0, turn * 0.7);
    body.add(one);
  }

  // Three toes in front and one behind.
  const toe = new CapsuleGeometry(0.02, 0.07, 4, 10).rotateX(Math.PI / 2).translate(0, 0, 0.045);
  const claw = new ConeGeometry(0.017, 0.055, 10).rotateX(Math.PI / 2 + 0.5).translate(0, -0.006, 0.112);
  const feet = [1, -1].map((side) => {
    const foot = new Group();
    foot.position.set(side * 0.105, 0.022, 0.05);
    foot.add(solid(new CylinderGeometry(0.03, 0.036, 0.11, 14), dark, 0, 0.055), solid(new SphereGeometry(0.038, 16, 12), plate));
    for (const turn of [-0.55, 0, 0.55, Math.PI]) {
      const one = new Group();
      one.rotation.y = turn;
      one.add(solid(toe, plate), solid(claw, dark));
      foot.add(one);
    }
    group.add(foot);
    return foot;
  });

  // The head, and all that it carries.
  const neck = new Group();
  neck.position.y = 0.635;
  const head = new Group();
  head.position.y = 0.155;
  neck.add(solid(new CylinderGeometry(0.15, 0.17, 0.06, 36), dark, 0, 0.005), head);
  body.add(neck);
  const skull = solid(new SphereGeometry(0.225, 48, 32), shell);
  skull.scale.set(1.12, 0.85, 0.92);
  head.add(skull);

  const lids = [];
  const pupils = [];
  const brows = [];
  for (const side of [1, -1]) {
    const eye = new Group();
    eye.position.set(side * 0.108, 0.012, 0.163);
    eye.rotation.y = side * 0.24;
    // A dish of plates around the eye, the ring that shines, then the lens.
    const dish = solid(new CylinderGeometry(0.128, 0.1, 0.035, 40).rotateX(Math.PI / 2), plate);
    eye.add(dish);
    for (let n = 0; n < 14; n++) {
      const turn = (n / 14) * 2 * Math.PI;
      const ray = solid(new BoxGeometry(0.007, 0.028, 0.008), dark, Math.cos(turn) * 0.111, Math.sin(turn) * 0.111, 0.018);
      ray.rotation.z = turn - Math.PI / 2;
      eye.add(ray);
    }
    eye.add(solid(new CylinderGeometry(0.094, 0.094, 0.03, 40).rotateX(Math.PI / 2), dark, 0, 0, 0.012));
    eye.add(new Mesh(new TorusGeometry(0.069, 0.0125, 14, 48), light).translateZ(0.03));
    const lens = solid(new SphereGeometry(0.064, 32, 20), glass, 0, 0, 0.012);
    lens.scale.z = 0.55;
    const pupil = new Mesh(new SphereGeometry(0.017, 16, 12), light);
    pupil.position.set(0, 0, 0.047);
    pupil.scale.z = 0.4;
    pupils.push(pupil);
    eye.add(lens, pupil);
    // Two shutters, above and below, close over the lens like those of a camera.
    const pair = [1, -1].map((way) => {
      const lid = solid(new SphereGeometry(0.086, 32, 12, 0, 2 * Math.PI, 0, Math.PI / 2), shell, 0, 0, 0.006);
      lid.scale.z = 0.62;
      lid.userData.way = way;
      eye.add(lid);
      return lid;
    });
    lids.push(pair);
    // The brow comes down to the beak and ends in a tuft: what makes it an owl.
    const brow = new Group();
    brow.position.set(side * 0.004, 0.083, 0.225);
    const long = solid(feather(0.06, 0.29, 0.016), plate, 0, 0, -0.012);
    long.rotation.set(0.45, 0, side * (Math.PI / 2 + 0.36), 'ZXY');
    brow.add(long);
    brows.push(brow);
    head.add(eye, brow);
    const tuft = solid(new ConeGeometry(0.052, 0.18, 5), shell, side * 0.185, 0.2, 0.005);
    tuft.rotation.set(-0.12, 0, -side * 0.42);
    tuft.scale.z = 0.5;
    head.add(tuft);
  }
  // The lower part of the beak turns when it talks.
  const beak = new Group();
  beak.position.set(0, -0.025, 0.215);
  beak.add(solid(new ConeGeometry(0.026, 0.085, 4).rotateY(Math.PI / 4).rotateX(Math.PI - 0.2), dark, 0, -0.045, 0.02));
  head.add(solid(new ConeGeometry(0.036, 0.125, 4).rotateY(Math.PI / 4).rotateX(Math.PI - 0.32), beakShell, 0, -0.04, 0.25), beak);

  let clock = 0;
  let blink = 1500; // ms before the next one
  let turning = 0; // ms left to go around
  const now = { think: 0, talk: 0, happy: 0, sad: 0, x: 0, y: 0 }; // how much of each mood, and where it looks

  function update({ elapsed, mood = 'idle', look = [0, 0], flap }) {
    clock += elapsed;
    const ease = 1 - Math.exp(-elapsed / 140);
    for (const name of ['think', 'talk', 'happy', 'sad']) now[name] += (Number(mood === name) - now[name]) * ease;
    now.x += (look[0] - now.x) * ease;
    now.y += (look[1] - now.y) * ease;
    const seconds = clock / 1000;

    blink -= elapsed;
    if (blink < -BLINK) blink = 1400 + Math.random() * 3600;
    const shut = blink < 0 ? Math.sin((-blink / BLINK) * Math.PI) : 0;
    const closed = Math.max(shut, 0.4 * now.think, 0.42 * now.sad);
    lids.forEach((pair) => pair.forEach((lid) => {
      const { way } = lid.userData;
      const cover = way > 0 ? closed : Math.max(shut, 0.4 * now.happy); // it smiles with the lower one
      lid.rotation.x = way > 0 ? -0.95 + cover * 2.05 : Math.PI + 0.95 - cover * 1.9;
    }));
    for (const pupil of pupils) pupil.position.set(now.x * 0.045, now.y * 0.045 - 0.012 * now.sad, 0.047);

    brows.forEach((brow, n) => {
      brow.rotation.z = (n ? 1 : -1) * (0.3 * now.sad + 0.12 * now.happy - 0.14 * now.think);
      brow.position.y = 0.083 + 0.015 * now.happy;
    });
    beak.rotation.x = 0.75 * now.talk * Math.abs(Math.sin(seconds * 11)) * (0.6 + 0.4 * Math.sin(seconds * 4.3));

    turning = Math.max(0, turning - elapsed);
    const around = MathUtils.smootherstep(1 - turning / SPIN, 0, 1) * 2 * Math.PI;
    neck.rotation.y = now.x + around + 0.05 * Math.sin(seconds * 0.7);
    head.rotation.x = -now.y * 0.7 + 0.42 * now.sad + (0.02 + 0.03 * now.talk) * Math.sin(seconds * 1.7);
    head.rotation.z = 0.24 * now.think * Math.sin(seconds * 0.9 + 1.2) + 0.12 * now.happy * Math.sin(seconds * 9);

    const hop = now.happy * Math.abs(Math.sin(seconds * 6.5));
    const flies = flap !== undefined;
    body.position.y = flies ? 0 : 0.1 * hop;
    for (const foot of feet) {
      foot.position.set(foot.position.x, flies ? 0.1 : 0.022 + 0.1 * hop, flies ? 0 : 0.05);
      foot.rotation.x = flies ? 0.9 : 0;
    }
    body.scale.set(1, 1 + 0.008 * Math.sin(seconds * 2) - 0.03 * now.sad, 1);
    wings.forEach((wing, n) => {
      const side = n ? -1 : 1;
      wing.rotation.z = side * (flap ?? 0.1 + 0.02 * Math.sin(seconds * 2) + now.happy * (1.25 + 0.55 * Math.sin(seconds * 13)));
      wing.rotation.x = 0.1;
    });
    heart.scale.setScalar(1 + 0.1 * Math.max(0, Math.sin(seconds * 2.4)) ** 6);
  }
  update({ elapsed: 0 });

  return { group, neck, update, spin: () => (turning = SPIN) };
}
